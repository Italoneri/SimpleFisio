import { registrarAuditoria } from "@/features/auditoria/registrar";
import { chaveEvento, chaveRemarcacao, chaveSerie, enfileirarAviso } from "@/features/lembretes/fila";
import { formatDiaEMes, somarMinutos } from "@/lib/datas";
import { db, type Tx } from "@/lib/db";
import { logger } from "@/lib/logger";
import { err, ok, type Result } from "@/lib/result";
import type { Appointment, AppointmentStatus, PatientResponse } from "@/generated/prisma/client";
import { horariosSuspensos } from "@/features/suspensao/bloqueio";
import { contarPorDia } from "./calendario";
import {
  diasDoPadrao,
  diasEscolhidos,
  intervaloNoDia,
  resumoDoAvisoDaSerie,
  sobrepoe,
  type Intervalo,
} from "./recorrencia";
import { podeTransicionar, STATUS_ATIVOS } from "./status";

export type Ator = { userId: string; role: "ADMIN" };

/** O paciente já está marcado em um horário que se sobrepõe. */
export type Conflito = { tipo: "paciente"; startsAt: Date };

export type ErroAgenda =
  | { tipo: "proibido" }
  | { tipo: "dados_invalidos" }
  | { tipo: "nao_encontrada" }
  | { tipo: "transicao_invalida" }
  /** Todas as datas da série foram tiradas no calendário. */
  | { tipo: "sem_datas" }
  | { tipo: "conflito"; conflitos: Conflito[] }
  /** O horário (ou alguma data da série) encosta numa suspensão de atendimento ativa. */
  | { tipo: "suspenso"; datas: Date[] };

export type NovaConsulta = { patientId: string; startsAt: Date };

export type NovaSerie = {
  patientId: string;
  primeiroDia: string;
  diasDaSemana: number[];
  hora: string;
  semanas: number;
  /** Dias do padrão tirados no calendário (AAAA-MM-DD). */
  desmarcadas?: string[];
  /** Dias fora do padrão acrescentados no calendário (AAAA-MM-DD). */
  extras?: string[];
  /** Horário próprio (HH:mm) de cada dia que não segue o horário da série. */
  horaDoDia?: ReadonlyMap<string, string>;
};

/** Dias em que a série vai cair: o padrão semanal, menos os tirados, mais os avulsos. */
export function diasDaSerie(input: NovaSerie): string[] {
  return diasEscolhidos({ padrao: diasDoPadrao(input), desmarcadas: input.desmarcadas ?? [], extras: input.extras ?? [] });
}

const DURACAO_PADRAO_MIN = 50;
const LIMITE_DA_AGENDA = 500;
/** Seis semanas de calendário; sobra folga mesmo com a clínica lotada. */
const LIMITE_DO_CALENDARIO = 5000;
const LIMITE_DO_PACIENTE = 100;

const PROIBIDO = err<ErroAgenda>({ tipo: "proibido" });
const NAO_ENCONTRADA = err<ErroAgenda>({ tipo: "nao_encontrada" });
const TRANSICAO_INVALIDA = err<ErroAgenda>({ tipo: "transicao_invalida" });

// ---------- Conflitos ----------

const NOMES_DAS_RESTRICOES = ["appointment_patient_no_overlap", "23P01"];
/** Chave fixa da trava da agenda inteira (pg_advisory_xact_lock). */
const CHAVE_DA_AGENDA = 4_242_001;

/** O banco recusou por causa da restrição de exclusão (dois salvamentos ao mesmo tempo). */
function ehViolacaoDeConflito(erro: unknown): boolean {
  const texto = erro instanceof Error ? `${erro.message} ${String(erro.cause ?? "")}` : String(erro);
  return NOMES_DAS_RESTRICOES.some((nome) => texto.includes(nome));
}

/**
 * Enfileira as gravações na agenda até o fim da transação. O volume da clínica é pequeno, então
 * uma trava só para a agenda inteira basta: sem ela, uma consulta marcada enquanto a recepção
 * suspende o atendimento poderia nascer dentro do intervalo suspenso.
 */
export async function travarAgenda(tx: Tx): Promise<void> {
  // O ::text existe porque o Prisma não sabe ler o retorno void da função.
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(${CHAVE_DA_AGENDA}::bigint)::text`;
}

/** Horários em que o paciente já tem consulta. */
async function buscarConflitos(
  tx: Tx,
  patientId: string,
  intervalos: Intervalo[],
  ignorarId?: string,
): Promise<Conflito[]> {
  if (intervalos.length === 0) return [];

  const ocupadas = await tx.appointment.findMany({
    where: {
      id: ignorarId ? { not: ignorarId } : undefined,
      patientId,
      status: { not: "CANCELADA" },
      OR: intervalos.map((i) => ({ startsAt: { lt: i.endsAt }, endsAt: { gt: i.startsAt } })),
    },
    select: { startsAt: true, endsAt: true },
    take: LIMITE_DA_AGENDA,
  });

  return intervalos
    .filter((intervalo) => ocupadas.some((ocupada) => sobrepoe(intervalo, ocupada)))
    .map((intervalo) => ({ tipo: "paciente", startsAt: intervalo.startsAt }));
}

/** Roda a gravação e transforma a recusa do banco por conflito em um erro de negócio. */
async function comBloqueioDeConflito<T>(
  patientId: string,
  intervalos: Intervalo[],
  gravar: () => Promise<Result<T, ErroAgenda>>,
): Promise<Result<T, ErroAgenda>> {
  try {
    return await gravar();
  } catch (erro) {
    if (!ehViolacaoDeConflito(erro)) throw erro;

    const conflitos = await buscarConflitos(db, patientId, intervalos);
    const semDetalhe: Conflito[] = [{ tipo: "paciente", startsAt: intervalos[0].startsAt }];
    return err({ tipo: "conflito", conflitos: conflitos.length > 0 ? conflitos : semDetalhe });
  }
}

// ---------- Apoio ----------

async function duracaoPadrao(): Promise<number> {
  const clinica = await db.clinicSettings.findUnique({
    where: { id: "clinica" },
    select: { defaultDurationMinutes: true },
  });
  return clinica?.defaultDurationMinutes ?? DURACAO_PADRAO_MIN;
}

async function pacienteAtivo(patientId: string): Promise<boolean> {
  return (await db.patient.count({ where: { id: patientId, active: true, anonymizedAt: null } })) === 1;
}

const estaAtiva = (consulta: Appointment): boolean => STATUS_ATIVOS.includes(consulta.status);

// ---------- Comandos da equipe ----------

export async function criarConsulta(
  actor: Ator,
  input: NovaConsulta,
  agora: Date = new Date(),
): Promise<Result<Appointment, ErroAgenda>> {
  if (actor.role !== "ADMIN") return PROIBIDO;
  if (!(await pacienteAtivo(input.patientId))) return err({ tipo: "dados_invalidos" });

  const intervalo = { startsAt: input.startsAt, endsAt: somarMinutos(input.startsAt, await duracaoPadrao()) };

  return comBloqueioDeConflito(input.patientId, [intervalo], () =>
    db.$transaction(async (tx) => {
      await travarAgenda(tx);
      const suspensas = await horariosSuspensos(tx, [intervalo]);
      if (suspensas.length > 0) return err({ tipo: "suspenso", datas: suspensas });
      const conflitos = await buscarConflitos(tx, input.patientId, [intervalo]);
      if (conflitos.length > 0) return err({ tipo: "conflito", conflitos });

      const consulta = await tx.appointment.create({
        data: {
          patientId: input.patientId,
          ...intervalo,
          scheduledAt: agora,
          createdById: actor.userId,
        },
      });
      await registrarAuditoria(tx, {
        actorUserId: actor.userId,
        action: "consulta.criar",
        entityType: "Appointment",
        entityId: consulta.id,
        details: { startsAt: consulta.startsAt.toISOString() },
      });
      if (consulta.startsAt > agora) {
        await enfileirarAviso(tx, {
          kind: "CRIADA",
          dedupeKey: chaveEvento(consulta.id, "CRIADA", consulta.startsAt),
          patientId: consulta.patientId,
          appointmentId: consulta.id,
          scheduledFor: agora,
        });
      }
      return ok(consulta);
    }),
  );
}

/**
 * Cria as consultas de uma série, ou nenhuma se alguma data conflitar. Datas com atendimento
 * suspenso são puladas, e o aviso ao paciente diz quais ("…, menos 2 de dezembro"): sem isso, o
 * "toda terça, de X a Y" faria o paciente ir num dia sem atendimento.
 */
export async function criarSerie(
  actor: Ator,
  input: NovaSerie,
  agora: Date = new Date(),
): Promise<Result<{ seriesId: string; total: number }, ErroAgenda>> {
  if (actor.role !== "ADMIN") return PROIBIDO;
  if (!(await pacienteAtivo(input.patientId))) return err({ tipo: "dados_invalidos" });

  const duracaoMin = await duracaoPadrao();
  const horaNoDia = (dia: string): string => input.horaDoDia?.get(dia) ?? input.hora;
  const intervalos = diasDaSerie(input).map((dia) => intervaloNoDia(dia, horaNoDia(dia), duracaoMin));
  if (intervalos.length === 0) return err({ tipo: "sem_datas" });

  return comBloqueioDeConflito(input.patientId, intervalos, () =>
    db.$transaction(async (tx) => {
      await travarAgenda(tx);
      const puladas = await horariosSuspensos(tx, intervalos);
      const instantesPulados = new Set(puladas.map((data) => data.getTime()));
      const marcadas = intervalos.filter((intervalo) => !instantesPulados.has(intervalo.startsAt.getTime()));
      if (marcadas.length === 0) return err({ tipo: "suspenso", datas: puladas });
      const conflitos = await buscarConflitos(tx, input.patientId, marcadas);
      if (conflitos.length > 0) return err({ tipo: "conflito", conflitos });

      const serie = await tx.appointmentSeries.create({
        data: {
          weekdays: input.diasDaSemana,
          startTime: input.hora,
          weeks: input.semanas,
          createdById: actor.userId,
        },
      });
      await tx.appointment.createMany({
        data: marcadas.map((intervalo) => ({
          patientId: input.patientId,
          ...intervalo,
          scheduledAt: agora,
          seriesId: serie.id,
          createdById: actor.userId,
        })),
      });
      await registrarAuditoria(tx, {
        actorUserId: actor.userId,
        action: "serie.criar",
        entityType: "AppointmentSeries",
        entityId: serie.id,
        details: { total: marcadas.length, puladas: puladas.length },
      });
      await avisarSerieCriada(tx, { seriesId: serie.id, input, marcadas, puladas, agora });
      return ok({ seriesId: serie.id, total: marcadas.length });
    }),
  );
}

async function avisarSerieCriada(
  tx: Tx,
  dados: { seriesId: string; input: NovaSerie; marcadas: Intervalo[]; puladas: Date[]; agora: Date },
): Promise<void> {
  const summary = resumoDoAvisoDaSerie(
    {
      ...dados.input,
      marcadas: dados.marcadas.map((intervalo) => intervalo.startsAt),
      suspensas: dados.puladas,
      desmarcadas: dados.input.desmarcadas ?? [],
    },
    dados.agora,
  );
  if (!summary) return;

  // Uma mensagem-resumo só: dezenas de avisos de uma vez pareceriam golpe.
  await enfileirarAviso(tx, {
    kind: "SERIE_CRIADA",
    dedupeKey: chaveSerie(dados.seriesId, "SERIE_CRIADA", dados.agora),
    patientId: dados.input.patientId,
    seriesId: dados.seriesId,
    summary,
    scheduledFor: dados.agora,
  });
}

export async function remarcarConsulta(
  actor: Ator,
  id: string,
  novoInicio: Date,
  agora: Date = new Date(),
): Promise<Result<Appointment, ErroAgenda>> {
  if (actor.role !== "ADMIN") return PROIBIDO;

  const atual = await db.appointment.findUnique({ where: { id } });
  if (!atual) return NAO_ENCONTRADA;
  if (!estaAtiva(atual)) return TRANSICAO_INVALIDA;
  // Mesmo horário (botão tocado duas vezes): nada muda e o paciente não recebe aviso repetido.
  if (atual.startsAt.getTime() === novoInicio.getTime()) return ok(atual);

  const duracaoMs = atual.endsAt.getTime() - atual.startsAt.getTime();
  const intervalo = { startsAt: novoInicio, endsAt: new Date(novoInicio.getTime() + duracaoMs) };

  return comBloqueioDeConflito(atual.patientId, [intervalo], () =>
    db.$transaction(async (tx) => {
      await travarAgenda(tx);
      const suspensas = await horariosSuspensos(tx, [intervalo]);
      if (suspensas.length > 0) return err({ tipo: "suspenso", datas: suspensas });
      const conflitos = await buscarConflitos(tx, atual.patientId, [intervalo], id);
      if (conflitos.length > 0) return err({ tipo: "conflito", conflitos });

      const consulta = await tx.appointment.update({
        where: { id },
        data: { ...intervalo, scheduledAt: agora, status: "AGENDADA", patientResponse: null, respondedAt: null },
      });
      await registrarAuditoria(tx, {
        actorUserId: actor.userId,
        action: "consulta.remarcar",
        entityType: "Appointment",
        entityId: id,
        details: { de: atual.startsAt.toISOString(), para: novoInicio.toISOString() },
      });
      if (novoInicio > agora) {
        await enfileirarAviso(tx, {
          kind: "REMARCADA",
          dedupeKey: chaveRemarcacao(id, novoInicio, agora),
          patientId: consulta.patientId,
          appointmentId: id,
          scheduledFor: agora,
        });
      }
      return ok(consulta);
    }),
  );
}

export type EscopoDoCancelamento = "esta" | "esta_e_proximas";

export async function cancelarConsulta(
  actor: Ator,
  id: string,
  escopo: EscopoDoCancelamento,
  agora: Date = new Date(),
): Promise<Result<{ canceladas: number }, ErroAgenda>> {
  if (actor.role !== "ADMIN") return PROIBIDO;

  const consulta = await db.appointment.findUnique({ where: { id } });
  if (!consulta) return NAO_ENCONTRADA;
  if (!estaAtiva(consulta)) return TRANSICAO_INVALIDA;

  const seriesId = escopo === "esta_e_proximas" ? consulta.seriesId : null;
  const canceladas = await db.$transaction(async (tx) => {
    const { count } = await tx.appointment.updateMany({
      where: seriesId
        ? { seriesId, startsAt: { gte: consulta.startsAt }, status: { in: STATUS_ATIVOS } }
        : { id, status: { in: STATUS_ATIVOS } },
      data: { status: "CANCELADA" },
    });
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: seriesId ? "serie.cancelar" : "consulta.cancelar",
      entityType: "Appointment",
      entityId: id,
      details: { canceladas: count, startsAt: consulta.startsAt.toISOString() },
    });
    if (consulta.startsAt > agora) await avisarCancelamento(tx, consulta, seriesId, agora);
    return count;
  });
  return ok({ canceladas });
}

async function avisarCancelamento(
  tx: Tx,
  consulta: Appointment,
  seriesId: string | null,
  agora: Date,
): Promise<void> {
  if (seriesId) {
    await enfileirarAviso(tx, {
      kind: "SERIE_CANCELADA",
      dedupeKey: chaveSerie(seriesId, "SERIE_CANCELADA", agora),
      patientId: consulta.patientId,
      seriesId,
      summary: `a partir de ${formatDiaEMes(consulta.startsAt)}`,
      scheduledFor: agora,
    });
    return;
  }
  await enfileirarAviso(tx, {
    kind: "CANCELADA",
    dedupeKey: chaveEvento(consulta.id, "CANCELADA", consulta.startsAt),
    patientId: consulta.patientId,
    appointmentId: consulta.id,
    scheduledFor: agora,
  });
}

export type StatusMarcavel = Extract<AppointmentStatus, "CONFIRMADA" | "REALIZADA" | "FALTOU">;

/** Confirmação, presença ou falta. Cancelar tem fluxo próprio (cancelarConsulta). */
export async function marcarStatus(
  actor: Ator,
  id: string,
  status: StatusMarcavel,
  agora: Date = new Date(),
): Promise<Result<Appointment, ErroAgenda>> {
  if (actor.role !== "ADMIN") return PROIBIDO;
  const atual = await db.appointment.findUnique({ where: { id } });
  if (!atual) return NAO_ENCONTRADA;
  if (!podeTransicionar(atual.status, status, { agora, startsAt: atual.startsAt })) {
    return TRANSICAO_INVALIDA;
  }

  const consulta = await db.$transaction(async (tx) => {
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "consulta.status",
      entityType: "Appointment",
      entityId: id,
      details: { de: atual.status, para: status },
    });
    return tx.appointment.update({ where: { id }, data: { status } });
  });
  return ok(consulta);
}

// ---------- Paciente ----------

/** Primeira consulta ativa que ainda não terminou. */
export function proximaConsulta(patientId: string, agora: Date = new Date()) {
  return db.appointment.findFirst({
    where: { patientId, status: { in: STATUS_ATIVOS }, endsAt: { gt: agora } },
    orderBy: { startsAt: "asc" },
  });
}

export function consultasFuturas(patientId: string, agora: Date = new Date()) {
  return db.appointment.findMany({
    where: { patientId, status: { in: STATUS_ATIVOS }, endsAt: { gt: agora } },
    orderBy: { startsAt: "asc" },
    take: LIMITE_DO_PACIENTE,
  });
}

/** Consultas passadas ou canceladas, da mais recente para a mais antiga. Não é prontuário. */
export function historico(patientId: string, agora: Date = new Date()) {
  return db.appointment.findMany({
    where: { patientId, OR: [{ endsAt: { lte: agora } }, { status: "CANCELADA" }] },
    orderBy: { startsAt: "desc" },
    take: LIMITE_DO_PACIENTE,
  });
}

export type ErroDePresenca = "nao_e_a_proxima" | "ja_comecou";

/** "Vou comparecer" / "Não vou poder ir". "Não vou" não cancela: só avisa a recepção. */
export async function responderPresenca(
  patientId: string,
  appointmentId: string,
  resposta: PatientResponse,
  agora: Date = new Date(),
): Promise<Result<void, ErroDePresenca>> {
  const proxima = await proximaConsulta(patientId, agora);
  if (proxima?.id !== appointmentId) return err("nao_e_a_proxima");
  if (proxima.startsAt <= agora) return err("ja_comecou");

  await db.appointment.update({
    where: { id: appointmentId },
    data: {
      patientResponse: resposta,
      respondedAt: agora,
      status: resposta === "VAI" ? "CONFIRMADA" : "AGENDADA",
    },
  });
  logger.info("agenda.responderPresenca", { appointmentId, resposta });
  return ok(undefined);
}

// ---------- Agenda da equipe ----------

export type FiltroDaAgenda = { inicio: Date; fim: Date };

const INCLUIR_NA_AGENDA = { patient: { select: { id: true, name: true } } } as const;

export function agendaEntre(filtro: FiltroDaAgenda) {
  return db.appointment.findMany({
    where: { startsAt: { gte: filtro.inicio, lt: filtro.fim } },
    orderBy: [{ startsAt: "asc" }, { createdAt: "asc" }],
    include: INCLUIR_NA_AGENDA,
    take: LIMITE_DA_AGENDA,
  });
}

export type ConsultaDaAgenda = Awaited<ReturnType<typeof agendaEntre>>[number];

/** Quantas consultas não canceladas cada dia do período tem, para o calendário da agenda. */
export async function consultasPorDia(filtro: FiltroDaAgenda): Promise<ReadonlyMap<string, number>> {
  const consultas = await db.appointment.findMany({
    where: { startsAt: { gte: filtro.inicio, lt: filtro.fim }, status: { not: "CANCELADA" } },
    select: { startsAt: true },
    take: LIMITE_DO_CALENDARIO,
  });
  return contarPorDia(consultas.map((consulta) => consulta.startsAt));
}

export function consultaComDetalhes(id: string) {
  return db.appointment.findUnique({ where: { id }, include: INCLUIR_NA_AGENDA });
}
