import type { PatientSession, SessionData } from "@/features/auth/sessao";
import { Prisma, type FeedbackTopic } from "@/generated/prisma/client";
import { db, type Tx } from "@/lib/db";
import { logger } from "@/lib/logger";
import { err, ok, type Result } from "@/lib/result";
import {
  LIMITE_DO_COMENTARIO,
  chaveDaPessoa,
  consultaParaAvaliar,
  inicioDaJanela,
  limiteDosComentariosAntigos,
  normalizarComentario,
  podeSerAvaliada,
  quemResponde,
  type ConsultaAvaliavel,
  type Nota,
  type Pessoa,
  type RespostaDaPessoa,
} from "./regras";

const LIMITE_DE_CONSULTAS = 20;

const DADOS_DA_CONSULTA = {
  id: true,
  startsAt: true,
  endsAt: true,
  status: true,
  patientResponse: true,
} satisfies Prisma.AppointmentSelect;

/** Nota dada e detalhes ainda não enviados: é quando a página "Quer contar mais?" abre. */
const SEM_DETALHES = { rating: { not: null }, detailsAt: null } satisfies Prisma.AppointmentFeedbackWhereInput;

const ehPaciente = (session: SessionData): session is PatientSession => session.kind === "PATIENT";

/** Quem está na sessão: o paciente ou um responsável que ainda existe. */
async function pessoaDaSessao(tx: Tx, session: PatientSession): Promise<Pessoa | null> {
  const paciente = await tx.patient.findUnique({
    where: { id: session.patientId },
    select: { phone: true, guardians: { select: { id: true, phone: true } } },
  });
  return paciente ? quemResponde(paciente, paciente.guardians, session.verifiedPhone) : null;
}

function respostasDaPessoa(
  tx: Tx,
  patientId: string,
  pessoa: Pessoa,
  filtro: Prisma.AppointmentFeedbackWhereInput = {},
): Promise<RespostaDaPessoa[]> {
  return tx.appointmentFeedback.findMany({
    where: { patientId, respondentKey: chaveDaPessoa(pessoa), ...filtro },
    select: { appointmentId: true, createdAt: true },
  });
}

/** A consulta que o cartão do Início oferece a esta pessoa, ou `null`. */
export async function avaliacaoPendente(
  session: SessionData,
  agora: Date = new Date(),
): Promise<{ appointmentId: string; startsAt: Date } | null> {
  if (!ehPaciente(session)) return null;
  const pessoa = await pessoaDaSessao(db, session);
  if (!pessoa) return null;
  const limite = inicioDaJanela(agora);
  const [consultas, respostas] = await Promise.all([
    db.appointment.findMany({
      where: { patientId: session.patientId, endsAt: { gt: limite, lte: agora } },
      select: DADOS_DA_CONSULTA,
      orderBy: { endsAt: "desc" },
      take: LIMITE_DE_CONSULTAS,
    }),
    respostasDaPessoa(db, session.patientId, pessoa, { createdAt: { gt: limite } }),
  ]);
  const escolhida = consultaParaAvaliar(consultas, respostas, agora);
  return escolhida ? { appointmentId: escolhida.id, startsAt: escolhida.startsAt } : null;
}

async function consultaAvaliavel(
  tx: Tx,
  session: PatientSession,
  pessoa: Pessoa,
  appointmentId: string,
  agora: Date,
): Promise<{ consulta: ConsultaAvaliavel; jaRespondida: boolean } | null> {
  const consulta = await tx.appointment.findFirst({
    where: { id: appointmentId, patientId: session.patientId },
    select: DADOS_DA_CONSULTA,
  });
  if (!consulta) return null;
  const respostas = await respostasDaPessoa(tx, session.patientId, pessoa, { appointmentId });
  if (respostas.length > 0) return { consulta, jaRespondida: true };
  return podeSerAvaliada(consulta, respostas, agora) ? { consulta, jaRespondida: false } : null;
}

/** Para a página da nota: só abre para a consulta que ainda pode ser avaliada por esta pessoa. */
export async function consultaParaNota(
  session: SessionData,
  appointmentId: string,
  agora: Date = new Date(),
): Promise<{ id: string; startsAt: Date } | null> {
  if (!ehPaciente(session)) return null;
  const pessoa = await pessoaDaSessao(db, session);
  if (!pessoa) return null;
  const achada = await consultaAvaliavel(db, session, pessoa, appointmentId, agora);
  return achada && !achada.jaRespondida ? { id: achada.consulta.id, startsAt: achada.consulta.startsAt } : null;
}

/** `nota` nulo é "Não quero avaliar". Quem já respondeu, inclusive em envio duplo, recebe `ja_respondida`. */
export async function darNota(
  session: SessionData,
  appointmentId: string,
  nota: Nota | null,
  agora: Date = new Date(),
): Promise<Result<"gravada" | "ja_respondida", "nao_pode_avaliar">> {
  if (!ehPaciente(session)) return err("nao_pode_avaliar");
  try {
    const gravada = await db.$transaction(async (tx): Promise<Result<Pessoa["tipo"] | "ja_respondida", "nao_pode_avaliar">> => {
      const pessoa = await pessoaDaSessao(tx, session);
      if (!pessoa) return err("nao_pode_avaliar");
      const achada = await consultaAvaliavel(tx, session, pessoa, appointmentId, agora);
      if (!achada) return err("nao_pode_avaliar");
      if (achada.jaRespondida) return ok("ja_respondida");
      await tx.appointmentFeedback.create({
        data: {
          appointmentId,
          patientId: session.patientId,
          respondent: pessoa.tipo,
          respondentKey: chaveDaPessoa(pessoa),
          guardianId: pessoa.tipo === "RESPONSAVEL" ? pessoa.guardianId : null,
          rating: nota,
        },
      });
      return ok(pessoa.tipo);
    });
    if (!gravada.ok) return gravada;
    if (gravada.value === "ja_respondida") return ok("ja_respondida");
    logger.info("avaliacao.nota", { appointmentId, respondent: gravada.value, nota });
    return ok("gravada");
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") return ok("ja_respondida");
    throw erro;
  }
}

export type Detalhes = { temas: FeedbackTopic[]; comentario: string; querContato: boolean };

export async function avaliacaoParaDetalhar(
  session: SessionData,
  appointmentId: string,
): Promise<{ startsAt: Date } | null> {
  if (!ehPaciente(session)) return null;
  const pessoa = await pessoaDaSessao(db, session);
  if (!pessoa) return null;
  const avaliacao = await db.appointmentFeedback.findFirst({
    where: { appointmentId, patientId: session.patientId, respondentKey: chaveDaPessoa(pessoa), ...SEM_DETALHES },
    select: { appointment: { select: { startsAt: true } } },
  });
  return avaliacao ? { startsAt: avaliacao.appointment.startsAt } : null;
}

export async function respostaDaPessoa(
  session: SessionData,
  appointmentId: string,
): Promise<{ wantsContact: boolean } | null> {
  if (!ehPaciente(session)) return null;
  const pessoa = await pessoaDaSessao(db, session);
  if (!pessoa) return null;
  return db.appointmentFeedback.findFirst({
    where: { appointmentId, patientId: session.patientId, respondentKey: chaveDaPessoa(pessoa) },
    select: { wantsContact: true },
  });
}

/** Detalhes só entram uma vez: a condição no `where` é o que segura o envio duplo. */
export async function contarMais(
  session: SessionData,
  appointmentId: string,
  detalhes: Detalhes,
  agora: Date = new Date(),
): Promise<Result<"gravados" | "vazio", "nao_pode_detalhar" | "comentario_longo">> {
  if (!ehPaciente(session)) return err("nao_pode_detalhar");
  const comentario = normalizarComentario(detalhes.comentario);
  if (comentario !== null && comentario.length > LIMITE_DO_COMENTARIO) return err("comentario_longo");
  const pessoa = await pessoaDaSessao(db, session);
  if (!pessoa) return err("nao_pode_detalhar");
  const alvo = { appointmentId, patientId: session.patientId, respondentKey: chaveDaPessoa(pessoa), ...SEM_DETALHES };

  const temas = [...new Set(detalhes.temas)];
  const vazio = temas.length === 0 && comentario === null && !detalhes.querContato;
  if (vazio) {
    const existe = await db.appointmentFeedback.count({ where: alvo });
    return existe > 0 ? ok("vazio") : err("nao_pode_detalhar");
  }
  const { count } = await db.appointmentFeedback.updateMany({
    where: alvo,
    data: { topics: temas, comment: comentario, wantsContact: detalhes.querContato, detailsAt: agora },
  });
  return count === 0 ? err("nao_pode_detalhar") : ok("gravados");
}

/** Retenção (LGPD): o texto some depois de 12 meses; nota e temas ficam. Idempotente. */
export async function apagarComentariosAntigos(agora: Date = new Date()): Promise<number> {
  const { count } = await db.appointmentFeedback.updateMany({
    where: { comment: { not: null }, createdAt: { lt: limiteDosComentariosAntigos(agora) } },
    data: { comment: null, commentErasedAt: agora },
  });
  return count;
}
