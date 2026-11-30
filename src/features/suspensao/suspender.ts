import { randomUUID } from "node:crypto";
import { travarAgenda, type Ator } from "@/features/agenda/consultas";
import type { Intervalo } from "@/features/agenda/recorrencia";
import { STATUS_ATIVOS } from "@/features/agenda/status";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { chaveSuspensao } from "@/features/lembretes/fila";
import { db, type Tx } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";

// Suspender atendimento: cancela as consultas dos intervalos que ainda não começaram, avisa cada
// paciente uma vez só e bloqueia novas marcações nos intervalos até alguém reabrir. Vários dias
// confirmados juntos viram uma suspensão por dia, todas no mesmo lote.

export type ErroDeSuspensao = "proibido" | "nao_encontrada" | "sem_dias";

const LIMITE_DE_CONSULTAS = 1000;
const LIMITE_DA_LISTA = 100;
/** Bem acima do que a clínica suspende em seis meses. */
const LIMITE_DO_CALENDARIO = 200;

/**
 * Consultas ativas que ainda não começaram e encostam no intervalo. Quem já começou fica como
 * está, mesmo sem presença marcada: suspender às 10h um intervalo das 8h às 18h não mexe nas das 8h.
 */
function consultasAtingidas(tx: Tx, intervalos: readonly Intervalo[], agora: Date) {
  return tx.appointment.findMany({
    where: {
      status: { in: STATUS_ATIVOS },
      startsAt: { gt: agora },
      OR: intervalos.map((intervalo) => ({ startsAt: { lt: intervalo.endsAt }, endsAt: { gt: intervalo.startsAt } })),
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
export async function previaDaSuspensao(
  intervalos: readonly Intervalo[],
  agora: Date = new Date(),
): Promise<PreviaDaSuspensao> {
  if (intervalos.length === 0) return { consultas: [], pacientes: 0, semLembretes: 0 };
  const consultas = await consultasAtingidas(db, intervalos, agora);
  const pacientes = [...new Set(consultas.map((c) => c.patient.id))];
  const semLembretes = await db.patient.count({ where: { id: { in: pacientes }, pushSubscriptions: { none: {} } } });
  return { consultas, pacientes: pacientes.length, semLembretes };
}

type SuspensaoCriada = Intervalo & { id: string };

/** Cancela o que a suspensão atinge e marca com ela. Devolve o paciente de cada consulta cancelada. */
async function cancelarAtingidas(tx: Tx, suspensao: SuspensaoCriada, agora: Date): Promise<string[]> {
  const atingidas = await consultasAtingidas(tx, [suspensao], agora);
  // O status entra no filtro porque cancelar uma consulta comum não passa pela trava da agenda.
  const canceladas = await tx.appointment.updateManyAndReturn({
    where: { id: { in: atingidas.map((c) => c.id) }, status: { in: STATUS_ATIVOS } },
    data: { status: "CANCELADA", suspensionId: suspensao.id },
    select: { patientId: true },
  });
  return canceladas.map((c) => c.patientId);
}

/**
 * Um aviso de suspensão por paciente no lote inteiro, e nenhum aviso comum de cancelamento: uma
 * mensagem só, mesmo com consultas em vários dias. O aviso fica ligado ao primeiro dia do paciente.
 */
async function avisarPacientes(tx: Tx, primeiroDiaDoPaciente: ReadonlyMap<string, string>, agora: Date): Promise<void> {
  await tx.reminder.createMany({
    data: [...primeiroDiaDoPaciente].map(([patientId, suspensionId]) => ({
      kind: "ATENDIMENTO_SUSPENSO" as const,
      dedupeKey: chaveSuspensao(suspensionId, patientId),
      patientId,
      suspensionId,
      scheduledFor: agora,
    })),
    skipDuplicates: true,
  });
}

async function auditarSuspensao(
  tx: Tx,
  dados: { actor: Ator; suspensao: SuspensaoCriada & { loteId: string }; pacientesDasCanceladas: readonly string[] },
): Promise<void> {
  const { actor, suspensao, pacientesDasCanceladas } = dados;
  await registrarAuditoria(tx, {
    actorUserId: actor.userId,
    action: "atendimento.suspender",
    entityType: "ServiceSuspension",
    entityId: suspensao.id,
    details: {
      startsAt: suspensao.startsAt.toISOString(),
      endsAt: suspensao.endsAt.toISOString(),
      loteId: suspensao.loteId,
      canceladas: pacientesDasCanceladas.length,
      pacientes: new Set(pacientesDasCanceladas).size,
    },
  });
}

const mesmoIntervalo = (a: Intervalo, b: Intervalo): boolean =>
  a.startsAt.getTime() === b.startsAt.getTime() && a.endsAt.getTime() === b.endsAt.getTime();

const porInicio = (a: Intervalo, b: Intervalo): number => a.startsAt.getTime() - b.startsAt.getTime();

/** Cria as suspensões do lote, cancela dia a dia e avisa cada paciente uma vez. Devolve o primeiro dia. */
async function criarLote(tx: Tx, dados: { actor: Ator; intervalos: Intervalo[]; agora: Date }): Promise<string> {
  const { actor, intervalos, agora } = dados;
  const loteId = randomUUID();
  const criadas = await tx.serviceSuspension.createManyAndReturn({
    data: intervalos.map((intervalo) => ({ ...intervalo, loteId, createdById: actor.userId })),
    select: { id: true, startsAt: true, endsAt: true, loteId: true },
  });
  const emOrdem = [...criadas].sort(porInicio);

  const primeiroDiaDoPaciente = new Map<string, string>();
  // Um dia de cada vez: a consulta que encosta em dois dias fica com o primeiro.
  for (const suspensao of emOrdem) {
    const pacientesDasCanceladas = await cancelarAtingidas(tx, suspensao, agora);
    pacientesDasCanceladas.forEach((patientId) => {
      if (!primeiroDiaDoPaciente.has(patientId)) primeiroDiaDoPaciente.set(patientId, suspensao.id);
    });
    await auditarSuspensao(tx, { actor, suspensao, pacientesDasCanceladas });
  }
  await avisarPacientes(tx, primeiroDiaDoPaciente, agora);
  return emOrdem[0].id;
}

/**
 * Confirma a suspensão sob a trava da agenda: nenhuma consulta nasce nos intervalos enquanto isso,
 * e o clique duplo (ou duas recepcionistas ao mesmo tempo) não duplica um dia que já está suspenso.
 */
export async function suspenderAtendimento(
  actor: Ator,
  intervalos: readonly Intervalo[],
  agora: Date = new Date(),
): Promise<Result<{ suspensionId: string }, ErroDeSuspensao>> {
  if (actor.role !== "ADMIN") return err("proibido");
  if (intervalos.length === 0) return err("sem_dias");

  const suspensionId = await db.$transaction(async (tx) => {
    await travarAgenda(tx);
    const existentes = await tx.serviceSuspension.findMany({
      where: { reopenedAt: null, OR: intervalos.map((i) => ({ startsAt: i.startsAt, endsAt: i.endsAt })) },
      orderBy: { startsAt: "asc" },
      select: { id: true, startsAt: true, endsAt: true },
    });
    const novos = intervalos.filter((intervalo) => !existentes.some((e) => mesmoIntervalo(e, intervalo)));
    if (novos.length === 0) return existentes[0].id;
    return criarLote(tx, { actor, intervalos: novos, agora });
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

/** Bem acima das consultas que a clínica tem em seis meses. */
const LIMITE_DE_CONSULTAS_DO_CALENDARIO = 5000;

/** Horários das consultas ativas que ainda não começaram, para o calendário contar o que seria cancelado. */
export function consultasAtivasEntre(periodo: { inicio: Date; fim: Date }): Promise<Intervalo[]> {
  return db.appointment.findMany({
    where: { status: { in: STATUS_ATIVOS }, startsAt: { gt: periodo.inicio, lt: periodo.fim } },
    orderBy: { startsAt: "asc" },
    select: { startsAt: true, endsAt: true },
    take: LIMITE_DE_CONSULTAS_DO_CALENDARIO,
  });
}
