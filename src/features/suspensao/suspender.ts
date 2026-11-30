import { travarAgenda, type Ator } from "@/features/agenda/consultas";
import type { Intervalo } from "@/features/agenda/recorrencia";
import { STATUS_ATIVOS } from "@/features/agenda/status";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { chaveSuspensao } from "@/features/lembretes/fila";
import { db, type Tx } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";

// Suspender atendimento: cancela as consultas de um intervalo que ainda não começaram, avisa cada
// paciente uma vez só e bloqueia novas marcações no intervalo até alguém reabrir.

export type ErroDeSuspensao = "proibido" | "nao_encontrada";

const LIMITE_DE_CONSULTAS = 1000;
const LIMITE_DA_LISTA = 100;
/** Bem acima do que a clínica suspende em seis meses. */
const LIMITE_DO_CALENDARIO = 200;

/**
 * Consultas ativas que ainda não começaram e encostam no intervalo. Quem já começou fica como
 * está, mesmo sem presença marcada: suspender às 10h um intervalo das 8h às 18h não mexe nas das 8h.
 */
function consultasAtingidas(tx: Tx, intervalo: Intervalo, agora: Date) {
  return tx.appointment.findMany({
    where: {
      status: { in: STATUS_ATIVOS },
      startsAt: { gt: agora, lt: intervalo.endsAt },
      endsAt: { gt: intervalo.startsAt },
    },
    orderBy: [{ startsAt: "asc" }, { createdAt: "asc" }],
    select: { id: true, startsAt: true, patient: { select: { id: true, name: true } } },
    take: LIMITE_DE_CONSULTAS,
  });
}

export type PreviaDaSuspensao = {
  consultas: Awaited<ReturnType<typeof consultasAtingidas>>;
  pacientes: number;
  semLembretes: number;
};

/** O que a página de confirmação mostra. É só uma prévia: a confirmação recalcula tudo. */
export async function previaDaSuspensao(intervalo: Intervalo, agora: Date = new Date()): Promise<PreviaDaSuspensao> {
  const consultas = await consultasAtingidas(db, intervalo, agora);
  const pacientes = [...new Set(consultas.map((c) => c.patient.id))];
  const semLembretes = await db.patient.count({ where: { id: { in: pacientes }, pushSubscriptions: { none: {} } } });
  return { consultas, pacientes: pacientes.length, semLembretes };
}

type Cancelamento = { suspensionId: string; canceladas: number; pacientes: number };

/** Cancela, marca com a suspensão e cria um aviso por paciente, tudo na transação da confirmação. */
async function cancelarAtingidas(tx: Tx, suspensionId: string, ids: string[], agora: Date): Promise<Cancelamento> {
  // O status entra no filtro porque cancelar uma consulta comum não passa pela trava da agenda.
  const canceladas = await tx.appointment.updateManyAndReturn({
    where: { id: { in: ids }, status: { in: STATUS_ATIVOS } },
    data: { status: "CANCELADA", suspensionId },
    select: { patientId: true },
  });
  const pacientes = [...new Set(canceladas.map((c) => c.patientId))];
  // Um aviso de suspensão por paciente, e nenhum aviso comum de cancelamento: uma mensagem só.
  await tx.reminder.createMany({
    data: pacientes.map((patientId) => ({
      kind: "ATENDIMENTO_SUSPENSO" as const,
      dedupeKey: chaveSuspensao(suspensionId, patientId),
      patientId,
      suspensionId,
      scheduledFor: agora,
    })),
    skipDuplicates: true,
  });
  return { suspensionId, canceladas: canceladas.length, pacientes: pacientes.length };
}

/**
 * Confirma a suspensão sob a trava da agenda: nenhuma consulta nasce no intervalo enquanto isso,
 * e o clique duplo (ou duas recepcionistas ao mesmo tempo) devolve a suspensão que já existe.
 */
export async function suspenderAtendimento(
  actor: Ator,
  intervalo: Intervalo,
  agora: Date = new Date(),
): Promise<Result<{ suspensionId: string }, ErroDeSuspensao>> {
  if (actor.role !== "ADMIN") return err("proibido");

  const suspensionId = await db.$transaction(async (tx) => {
    await travarAgenda(tx);
    const existente = await tx.serviceSuspension.findFirst({
      where: { reopenedAt: null, startsAt: intervalo.startsAt, endsAt: intervalo.endsAt },
      select: { id: true },
    });
    if (existente) return existente.id;

    const atingidas = await consultasAtingidas(tx, intervalo, agora);
    const suspensao = await tx.serviceSuspension.create({ data: { ...intervalo, createdById: actor.userId } });
    const resultado = await cancelarAtingidas(tx, suspensao.id, atingidas.map((c) => c.id), agora);
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "atendimento.suspender",
      entityType: "ServiceSuspension",
      entityId: suspensao.id,
      details: {
        startsAt: intervalo.startsAt.toISOString(),
        endsAt: intervalo.endsAt.toISOString(),
        canceladas: resultado.canceladas,
        pacientes: resultado.pacientes,
      },
    });
    return suspensao.id;
  });
  return ok({ suspensionId });
}

/** Libera novas marcações no intervalo. Não restaura as consultas canceladas e não avisa ninguém. */
export async function reabrirAtendimento(
  actor: Ator,
  suspensionId: string,
  agora: Date = new Date(),
): Promise<Result<void, ErroDeSuspensao>> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    await travarAgenda(tx);
    const { count } = await tx.serviceSuspension.updateMany({
      where: { id: suspensionId, reopenedAt: null },
      data: { reopenedAt: agora, reopenedById: actor.userId },
    });
    // Já reaberta (clique duplo): nada muda.
    if (count === 0) {
      const existe = (await tx.serviceSuspension.count({ where: { id: suspensionId } })) === 1;
      return existe ? ok(undefined) : err("nao_encontrada");
    }
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "atendimento.reabrir",
      entityType: "ServiceSuspension",
      entityId: suspensionId,
    });
    return ok(undefined);
  });
}

export function buscarSuspensao(id: string) {
  return db.serviceSuspension.findUnique({ where: { id } });
}

/** Lista "Atendimento suspenso": as mais recentes primeiro, ativas e reabertas. */
export function listarSuspensoes() {
  return db.serviceSuspension.findMany({
    orderBy: { startsAt: "desc" },
    include: { _count: { select: { appointments: true } } },
    take: LIMITE_DA_LISTA,
  });
}

/** Suspensões ativas que encostam no período, para marcar os calendários. */
export function suspensoesAtivasEntre(periodo: { inicio: Date; fim: Date }): Promise<Intervalo[]> {
  return db.serviceSuspension.findMany({
    where: { reopenedAt: null, startsAt: { lt: periodo.fim }, endsAt: { gt: periodo.inicio } },
    orderBy: { startsAt: "asc" },
    select: { startsAt: true, endsAt: true },
    take: LIMITE_DO_CALENDARIO,
  });
}
