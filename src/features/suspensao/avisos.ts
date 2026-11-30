import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import type { Prisma } from "@/generated/prisma/client";
import { ORDEM_DAS_SITUACOES, situacaoDoAviso, type SituacaoDoAviso } from "./regras";

// Quem já sabe da suspensão: a tela de avisos da recepção, o "Já liguei" e o "ciente" do paciente.

const TIPO = "ATENDIMENTO_SUSPENSO" satisfies Prisma.ReminderWhereInput["kind"];
const LIMITE_DE_AVISOS = 1000;
const LIMITE_DE_RECADOS = 20;
/** Bem acima dos dias que a clínica suspende de uma vez. */
const LIMITE_DE_DIAS_DO_LOTE = 100;

const DADOS_DO_AVISO = {
  id: true,
  status: true,
  error: true,
  seenAt: true,
  calledAt: true,
  patient: {
    select: {
      id: true,
      name: true,
      phone: true,
      guardians: { select: { name: true, phone: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] },
    },
  },
} satisfies Prisma.ReminderSelect;

/** Telefone para a recepção ligar. `nome` nulo é o celular do próprio paciente. */
export type TelefoneParaLigar = { nome: string | null; phone: string };

export type AvisoDoPaciente = {
  reminderId: string;
  nomeDoPaciente: string;
  /** Inícios das consultas deste paciente canceladas por esta suspensão. */
  consultas: Date[];
  telefones: TelefoneParaLigar[];
  situacao: SituacaoDoAviso;
  /** Por que o aviso não saiu, quando "Não enviado". */
  motivo: string | null;
};

type PacienteDoAviso = { name: string | null; phone: string | null; guardians: { name: string; phone: string }[] };

/** Responsáveis primeiro, com o nome de cada um: quem não tem celular próprio depende deles. */
function telefonesDe(paciente: PacienteDoAviso): TelefoneParaLigar[] {
  const responsaveis = paciente.guardians.map((g) => ({ nome: g.name, phone: g.phone }));
  return paciente.phone ? [...responsaveis, { nome: null, phone: paciente.phone }] : responsaveis;
}

export type ListaDeAvisos = { situacao: SituacaoDoAviso; avisos: AvisoDoPaciente[] };

const agruparPorSituacao = (avisos: AvisoDoPaciente[]): ListaDeAvisos[] =>
  ORDEM_DAS_SITUACOES.map((situacao) => ({ situacao, avisos: avisos.filter((a) => a.situacao === situacao) }));

/**
 * A suspensão, os outros dias suspensos junto com ela (o lote) e, por paciente avisado, em que pé
 * está o aviso. Cada paciente cai em uma lista só, com as consultas canceladas em todos os dias.
 */
export async function avisosDaSuspensao(suspensionId: string) {
  const suspensao = await db.serviceSuspension.findUnique({ where: { id: suspensionId } });
  if (!suspensao) return null;

  const lote = await db.serviceSuspension.findMany({
    where: { loteId: suspensao.loteId },
    orderBy: { startsAt: "asc" },
    select: { id: true, startsAt: true, endsAt: true, reopenedAt: true },
    take: LIMITE_DE_DIAS_DO_LOTE,
  });
  const doLote = { suspensionId: { in: lote.map((dia) => dia.id) } };
  const [reminders, appointments] = await Promise.all([
    db.reminder.findMany({ where: { kind: TIPO, ...doLote }, select: DADOS_DO_AVISO, take: LIMITE_DE_AVISOS }),
    db.appointment.findMany({
      where: doLote,
      select: { patientId: true, startsAt: true },
      orderBy: { startsAt: "asc" },
      take: LIMITE_DE_AVISOS,
    }),
  ]);

  const avisos = reminders
    .map((aviso) => ({
      reminderId: aviso.id,
      nomeDoPaciente: aviso.patient.name ?? "Paciente removido",
      consultas: appointments.filter((c) => c.patientId === aviso.patient.id).map((c) => c.startsAt),
      telefones: telefonesDe(aviso.patient),
      situacao: situacaoDoAviso(aviso),
      motivo: aviso.status === "IGNORADO" ? aviso.error : null,
    }))
    .sort((a, b) => a.nomeDoPaciente.localeCompare(b.nomeDoPaciente, "pt-BR"));
  return { suspensao, lote, listas: agruparPorSituacao(avisos), total: avisos.length };
}

/** "Já liguei": tira o paciente de "Precisa ligar". A auditoria não leva telefone. */
export async function registrarLigacao(
  actor: Ator,
  reminderId: string,
  agora: Date = new Date(),
): Promise<Result<void, "proibido" | "nao_encontrado">> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    const aviso = await tx.reminder.findFirst({ where: { id: reminderId, kind: TIPO }, select: { suspensionId: true } });
    if (!aviso) return err("nao_encontrado");

    // Clique duplo não troca o horário nem a pessoa da primeira ligação.
    const { count } = await tx.reminder.updateMany({
      where: { id: reminderId, calledAt: null },
      data: { calledAt: agora, calledById: actor.userId },
    });
    if (count === 1) {
      await registrarAuditoria(tx, {
        actorUserId: actor.userId,
        action: "atendimento.ja_liguei",
        entityType: "Reminder",
        entityId: reminderId,
        details: { suspensionId: aviso.suspensionId },
      });
    }
    return ok(undefined);
  });
}

/** Consultas do paciente canceladas por uma suspensão e que ainda não aconteceriam. */
const canceladasPorSuspensao = (patientId: string, agora: Date) =>
  ({
    patientId,
    suspensionId: { not: null },
    status: "CANCELADA",
    startsAt: { gt: agora },
  }) satisfies Prisma.AppointmentWhereInput;

/** Recados do Início: um por consulta cancelada pela suspensão, até o dia dela passar. */
export function recadosDeSuspensao(patientId: string, agora: Date = new Date()) {
  return db.appointment.findMany({
    where: canceladasPorSuspensao(patientId, agora),
    orderBy: { startsAt: "asc" },
    select: { id: true, startsAt: true },
    take: LIMITE_DE_RECADOS,
  });
}

/**
 * O paciente abriu o Início com o recado na tela: é o "ciente" da recepção. Só marca os avisos
 * dos lotes cujo recado ainda aparece, e nunca troca o horário da primeira vez.
 */
export async function marcarCiente(patientId: string, agora: Date = new Date()): Promise<number> {
  const recados = await db.appointment.findMany({
    where: canceladasPorSuspensao(patientId, agora),
    select: { suspension: { select: { loteId: true } } },
    take: LIMITE_DE_RECADOS,
  });
  const lotes = [...new Set(recados.flatMap((recado) => (recado.suspension ? [recado.suspension.loteId] : [])))];
  if (lotes.length === 0) return 0;

  const { count } = await db.reminder.updateMany({
    where: { patientId, kind: TIPO, seenAt: null, suspension: { loteId: { in: lotes } } },
    data: { seenAt: agora },
  });
  return count;
}
