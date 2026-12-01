import type { PatientSession, SessionData } from "@/features/auth/sessao";
import { Prisma, type FeedbackTopic } from "@/generated/prisma/client";
import { db, type Tx } from "@/lib/db";
import { logger } from "@/lib/logger";
import { err, ok, type Result } from "@/lib/result";
import {
  LIMITE_DO_COMENTARIO,
  chaveDaPessoa,
  consultaParaAvaliar,
  dentroDoPrazo,
  ehNota,
  ehNotaBaixa,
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
): Promise<{ startsAt: Date; nota: Nota } | null> {
  if (!ehPaciente(session)) return null;
  const pessoa = await pessoaDaSessao(db, session);
  if (!pessoa) return null;
  const avaliacao = await db.appointmentFeedback.findFirst({
    where: { appointmentId, patientId: session.patientId, respondentKey: chaveDaPessoa(pessoa), ...SEM_DETALHES },
    select: { rating: true, appointment: { select: { startsAt: true } } },
  });
  return avaliacao && ehNota(avaliacao.rating) ? { startsAt: avaliacao.appointment.startsAt, nota: avaliacao.rating } : null;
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
  const linha = await db.appointmentFeedback.findFirst({ where: alvo, select: { rating: true } });
  if (!linha || !ehNota(linha.rating)) return err("nao_pode_detalhar");
  // Nota alta não oferece a ligação: um querContato forjado no envio não chega à recepção.
  const querContato = detalhes.querContato && ehNotaBaixa(linha.rating);
  const { count } = await db.appointmentFeedback.updateMany({
    where: { ...alvo, rating: linha.rating },
    data: { topics: temas, comment: comentario, wantsContact: querContato, detailsAt: agora },
  });
  return count === 0 ? err("nao_pode_detalhar") : ok("gravados");
}

export type MinhaAvaliacao = {
  nota: Nota | null;
  temas: FeedbackTopic[];
  comentario: string | null;
  comentarioApagado: boolean;
  querContato: boolean;
};

export type AvaliacaoNoHistorico = { avaliacao: MinhaAvaliacao | null; podeAvaliar: boolean };

const DADOS_DA_AVALIACAO = {
  appointmentId: true,
  rating: true,
  topics: true,
  comment: true,
  commentErasedAt: true,
  wantsContact: true,
} satisfies Prisma.AppointmentFeedbackSelect;

type LinhaDaAvaliacao = Prisma.AppointmentFeedbackGetPayload<{ select: typeof DADOS_DA_AVALIACAO }>;

function paraMinhaAvaliacao(linha: LinhaDaAvaliacao): MinhaAvaliacao {
  return {
    nota: ehNota(linha.rating) ? linha.rating : null,
    temas: linha.topics,
    comentario: linha.comment,
    comentarioApagado: linha.commentErasedAt !== null,
    querContato: linha.wantsContact,
  };
}

/** A avaliação da pessoa da sessão para cada consulta da lista; nunca a de outra pessoa. */
export async function avaliacoesNoHistorico(
  session: SessionData,
  consultas: readonly ConsultaAvaliavel[],
  agora: Date = new Date(),
): Promise<Map<string, AvaliacaoNoHistorico>> {
  if (!ehPaciente(session) || consultas.length === 0) return new Map();
  const pessoa = await pessoaDaSessao(db, session);
  if (!pessoa) return new Map();
  const linhas = await db.appointmentFeedback.findMany({
    where: {
      patientId: session.patientId,
      respondentKey: chaveDaPessoa(pessoa),
      appointmentId: { in: consultas.map((c) => c.id) },
    },
    select: DADOS_DA_AVALIACAO,
  });
  const porConsulta = new Map(linhas.map((linha) => [linha.appointmentId, paraMinhaAvaliacao(linha)]));
  return new Map(
    consultas.map((c) => [c.id, { avaliacao: porConsulta.get(c.id) ?? null, podeAvaliar: dentroDoPrazo(c, agora) }]),
  );
}

/** Uma consulta do paciente da sessão com a avaliação desta pessoa; `null` se a consulta não é dele. */
export async function minhaAvaliacao(
  session: SessionData,
  appointmentId: string,
  agora: Date = new Date(),
): Promise<({ consulta: { id: string; startsAt: Date } } & AvaliacaoNoHistorico) | null> {
  if (!ehPaciente(session)) return null;
  const consulta = await db.appointment.findFirst({
    where: { id: appointmentId, patientId: session.patientId },
    select: DADOS_DA_CONSULTA,
  });
  if (!consulta) return null;
  const achada = (await avaliacoesNoHistorico(session, [consulta], agora)).get(consulta.id);
  return achada ? { consulta: { id: consulta.id, startsAt: consulta.startsAt }, ...achada } : null;
}

/** Para a página da nota em modo "Enviar de novo": já respondida por esta pessoa e ainda no prazo. */
export async function consultaParaRefazer(
  session: SessionData,
  appointmentId: string,
  agora: Date = new Date(),
): Promise<{ id: string; startsAt: Date } | null> {
  const achada = await minhaAvaliacao(session, appointmentId, agora);
  return achada?.avaliacao && achada.podeAvaliar ? achada.consulta : null;
}

/** Troca a resposta na mesma linha: id e createdAt ficam, então o cartão do Início não espera mais por isso. */
export async function refazerNota(
  session: SessionData,
  appointmentId: string,
  nota: Nota | null,
  agora: Date = new Date(),
): Promise<Result<"refeita", "nao_pode_refazer">> {
  if (!ehPaciente(session)) return err("nao_pode_refazer");
  const pessoa = await pessoaDaSessao(db, session);
  if (!pessoa || !(await consultaParaRefazer(session, appointmentId, agora))) return err("nao_pode_refazer");
  const { count } = await db.appointmentFeedback.updateMany({
    where: { appointmentId, patientId: session.patientId, respondentKey: chaveDaPessoa(pessoa) },
    data: {
      rating: nota,
      topics: [],
      comment: null,
      wantsContact: false,
      detailsAt: null,
      calledAt: null,
      calledById: null,
      commentErasedAt: null,
    },
  });
  if (count === 0) return err("nao_pode_refazer");
  logger.info("avaliacao.refeita", { appointmentId, respondent: pessoa.tipo, nota });
  return ok("refeita");
}

/** Sempre permitido: a avaliação é da pessoa. Segundo envio (voltar do navegador) não é erro. */
export async function excluirAvaliacao(
  session: SessionData,
  appointmentId: string,
): Promise<Result<"excluida" | "nada_para_excluir", "nao_pode_excluir">> {
  if (!ehPaciente(session)) return err("nao_pode_excluir");
  const pessoa = await pessoaDaSessao(db, session);
  if (!pessoa) return err("nao_pode_excluir");
  const consultaDoPaciente = await db.appointment.count({ where: { id: appointmentId, patientId: session.patientId } });
  if (consultaDoPaciente === 0) return err("nao_pode_excluir");
  const { count } = await db.appointmentFeedback.deleteMany({
    where: { appointmentId, patientId: session.patientId, respondentKey: chaveDaPessoa(pessoa) },
  });
  if (count === 0) return ok("nada_para_excluir");
  logger.info("avaliacao.excluida", { appointmentId, respondent: pessoa.tipo });
  return ok("excluida");
}

/** Retenção (LGPD): o texto some depois de 12 meses; nota e temas ficam. Idempotente. */
export async function apagarComentariosAntigos(agora: Date = new Date()): Promise<number> {
  const { count } = await db.appointmentFeedback.updateMany({
    where: { comment: { not: null }, createdAt: { lt: limiteDosComentariosAntigos(agora) } },
    data: { comment: null, commentErasedAt: agora },
  });
  return count;
}
