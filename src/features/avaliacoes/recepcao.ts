import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import type { FeedbackRespondent, FeedbackTopic, Prisma } from "@/generated/prisma/client";
import { primeiroNome } from "@/lib/datas";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";
import { montarCsv, type LinhaDoCsv } from "./csv";
import {
  ehNota,
  resumirAvaliacoes,
  type Nota,
  type NotaDoResumo,
  type PeriodoDasAvaliacoes,
  type Resumo,
} from "./regras";

const LIMITE_DAS_NOTAS_DO_RESUMO = 10_000;
const LIMITE_DOS_PEDIDOS_DE_CONTATO = 100;
export const RESPOSTAS_POR_PAGINA = 20;
export const LIMITE_DO_CSV = 5000;

const SEM_FALTAS_NEM_CANCELAMENTOS = { notIn: ["FALTOU", "CANCELADA"] } satisfies Prisma.EnumAppointmentStatusFilter;

const noPeriodo = (periodo: PeriodoDasAvaliacoes) =>
  ({ startsAt: { gte: periodo.inicio, lt: periodo.fim } }) satisfies Prisma.AppointmentWhereInput;

/** Quem avisou que não ia (resposta nula não conta como aviso) fica de fora da taxa. */
const avaliaveisAte = (periodo: PeriodoDasAvaliacoes, agora: Date) =>
  ({
    ...noPeriodo(periodo),
    endsAt: { lte: agora },
    status: SEM_FALTAS_NEM_CANCELAMENTOS,
    OR: [{ patientResponse: null }, { patientResponse: { not: "NAO_VAI" } }],
  }) satisfies Prisma.AppointmentWhereInput;

export async function resumoDoPeriodo(
  periodo: PeriodoDasAvaliacoes,
  agora: Date = new Date(),
): Promise<Resumo & { consultas: number; avaliadas: number }> {
  const [linhas, consultas, avaliadas] = await Promise.all([
    db.appointmentFeedback.findMany({
      where: { rating: { not: null }, appointment: { ...noPeriodo(periodo), status: SEM_FALTAS_NEM_CANCELAMENTOS } },
      select: { rating: true, respondent: true, topics: true },
      take: LIMITE_DAS_NOTAS_DO_RESUMO,
    }),
    db.appointment.count({ where: avaliaveisAte(periodo, agora) }),
    db.appointment.count({
      where: { ...avaliaveisAte(periodo, agora), feedbacks: { some: { rating: { not: null } } } },
    }),
  ]);
  const notas = linhas.flatMap(({ rating, respondent, topics }): NotaDoResumo[] =>
    ehNota(rating) ? [{ rating, respondent, topics }] : [],
  );
  return { ...resumirAvaliacoes(notas), consultas, avaliadas };
}

export type PedidoDeContato = {
  id: string;
  quem: string;
  telefone: string | null;
  startsAt: Date;
  nota: Nota | null;
  temas: FeedbackTopic[];
  comentario: string | null;
  comentarioApagado: boolean;
};

/** Quem a recepção deve ligar: o responsável que respondeu, ou a paciente quando ele já foi removido. */
function quemPediu(
  respondent: FeedbackRespondent,
  paciente: { name: string | null; phone: string | null },
  responsavel: { name: string; phone: string } | null,
): { quem: string; telefone: string | null } {
  const nome = paciente.name ?? "Paciente removido";
  if (respondent === "PACIENTE") return { quem: nome, telefone: paciente.phone };
  const primeiro = primeiroNome(nome);
  if (responsavel) return { quem: `${responsavel.name} (responsável por ${primeiro})`, telefone: responsavel.phone };
  return { quem: `Responsável removido (paciente: ${primeiro})`, telefone: paciente.phone };
}

export async function pediramContato(): Promise<PedidoDeContato[]> {
  const linhas = await db.appointmentFeedback.findMany({
    where: { wantsContact: true, calledAt: null },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: LIMITE_DOS_PEDIDOS_DE_CONTATO,
    select: {
      id: true,
      respondent: true,
      rating: true,
      topics: true,
      comment: true,
      commentErasedAt: true,
      patient: { select: { name: true, phone: true } },
      guardian: { select: { name: true, phone: true } },
      appointment: { select: { startsAt: true } },
    },
  });
  return linhas.map((linha) => ({
    id: linha.id,
    ...quemPediu(linha.respondent, linha.patient, linha.guardian),
    startsAt: linha.appointment.startsAt,
    nota: ehNota(linha.rating) ? linha.rating : null,
    temas: linha.topics,
    comentario: linha.comment,
    comentarioApagado: linha.commentErasedAt !== null,
  }));
}

export type RespostaDaRecepcao = {
  id: string;
  startsAt: Date;
  respondent: FeedbackRespondent;
  nota: Nota | null;
  temas: FeedbackTopic[];
  comentario: string | null;
  comentarioApagado: boolean;
  situacao: "FALTOU" | "CANCELADA" | null;
  ligouEm: Date | null;
  ligouQuem: string | null;
};

/** Anônimo de propósito: o único nome que sai daqui é o de quem da equipe ligou. */
export async function respostasDoPeriodo(
  periodo: PeriodoDasAvaliacoes,
  pagina: number,
): Promise<{ itens: RespostaDaRecepcao[]; total: number; paginas: number }> {
  const where = { rating: { not: null }, appointment: noPeriodo(periodo) } satisfies Prisma.AppointmentFeedbackWhereInput;
  const [linhas, total] = await Promise.all([
    db.appointmentFeedback.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (Math.max(pagina, 1) - 1) * RESPOSTAS_POR_PAGINA,
      take: RESPOSTAS_POR_PAGINA,
      select: {
        id: true,
        respondent: true,
        rating: true,
        topics: true,
        comment: true,
        commentErasedAt: true,
        calledAt: true,
        calledBy: { select: { name: true } },
        appointment: { select: { startsAt: true, status: true } },
      },
    }),
    db.appointmentFeedback.count({ where }),
  ]);
  const itens = linhas.map(
    (linha): RespostaDaRecepcao => ({
      id: linha.id,
      startsAt: linha.appointment.startsAt,
      respondent: linha.respondent,
      nota: ehNota(linha.rating) ? linha.rating : null,
      temas: linha.topics,
      comentario: linha.comment,
      comentarioApagado: linha.commentErasedAt !== null,
      situacao: linha.appointment.status === "FALTOU" || linha.appointment.status === "CANCELADA" ? linha.appointment.status : null,
      ligouEm: linha.calledAt,
      ligouQuem: linha.calledBy?.name ?? null,
    }),
  );
  return { itens, total, paginas: Math.max(Math.ceil(total / RESPOSTAS_POR_PAGINA), 1) };
}

/** "Já liguei": tira o pedido da lista. A auditoria não leva telefone nem comentário. */
export async function registrarLigacaoDaAvaliacao(
  actor: Ator,
  feedbackId: string,
  agora: Date = new Date(),
): Promise<Result<void, "proibido" | "nao_encontrado">> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    const pedido = await tx.appointmentFeedback.findFirst({
      where: { id: feedbackId, wantsContact: true },
      select: { appointmentId: true },
    });
    if (!pedido) return err("nao_encontrado");

    // Clique duplo não troca o horário nem a pessoa da primeira ligação.
    const { count } = await tx.appointmentFeedback.updateMany({
      where: { id: feedbackId, wantsContact: true, calledAt: null },
      data: { calledAt: agora, calledById: actor.userId },
    });
    if (count === 1) {
      await registrarAuditoria(tx, {
        actorUserId: actor.userId,
        action: "avaliacao.ligou",
        entityType: "AppointmentFeedback",
        entityId: feedbackId,
        details: { appointmentId: pedido.appointmentId },
      });
    }
    return ok(undefined);
  });
}

/** Planilha anônima para a coordenação: sem nome, telefone nem id. A auditoria guarda só o período e a contagem. */
export async function exportarAvaliacoes(actor: Ator, periodo: PeriodoDasAvaliacoes): Promise<Result<string, "proibido">> {
  if (actor.role !== "ADMIN") return err("proibido");

  return db.$transaction(async (tx) => {
    const respostas = await tx.appointmentFeedback.findMany({
      where: { rating: { not: null }, appointment: noPeriodo(periodo) },
      orderBy: [{ appointment: { startsAt: "asc" } }, { id: "asc" }],
      take: LIMITE_DO_CSV,
      select: {
        respondent: true,
        rating: true,
        topics: true,
        comment: true,
        wantsContact: true,
        appointment: { select: { startsAt: true, status: true } },
      },
    });
    const linhas = respostas.flatMap(({ rating, appointment, ...resposta }): LinhaDoCsv[] =>
      ehNota(rating)
        ? [
            {
              startsAt: appointment.startsAt,
              respondent: resposta.respondent,
              nota: rating,
              temas: resposta.topics,
              comentario: resposta.comment,
              pediuContato: resposta.wantsContact,
              status: appointment.status,
            },
          ]
        : [],
    );
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "avaliacao.exportar",
      entityType: "AppointmentFeedback",
      entityId: `${periodo.desde}..${periodo.ate}`,
      details: { desde: periodo.desde, ate: periodo.ate, linhas: linhas.length },
    });
    return ok(montarCsv(linhas));
  });
}
