import { registrarAuditoria } from "@/features/auditoria/registrar";
import { chaveEvento, chaveRemarcacao, chaveSerie, enfileirarAviso } from "@/features/lembretes/fila";
import { formatDiaEMes, somarMinutos } from "@/lib/datas";
import { db, type Tx } from "@/lib/db";
import { logger } from "@/lib/logger";
import { err, ok, type Result } from "@/lib/result";
import type { Appointment, AppointmentStatus, PatientResponse } from "@/generated/prisma/client";
import { expandirRecorrencia, resumoDaSerie, type Intervalo } from "./recorrencia";
import { podeTransicionar, STATUS_ATIVOS } from "./status";

export type Ator = { userId: string; role: "ADMIN" | "PROFISSIONAL" };

/** "lotado": o profissional já atende o máximo de pacientes naquele horário. "paciente": ele já está marcado ali. */
export type Conflito = { tipo: "lotado" | "paciente"; startsAt: Date };

export type ErroAgenda =
  | { tipo: "proibido" }
  | { tipo: "dados_invalidos" }
  | { tipo: "nao_encontrada" }
  | { tipo: "transicao_invalida" }
  | { tipo: "conflito"; conflitos: Conflito[] };

export type NovaConsulta = {
  patientId: string;
  professionalId: string;
  roomId?: string;
  startsAt: Date;
};

export type NovaSerie = {
  patientId: string;
  professionalId: string;
  roomId?: string;
  primeiroDia: string;
  diasDaSemana: number[];
  hora: string;
  semanas: number;
};

type Participantes = { patientId: string; professionalId: string; roomId?: string };

const DURACAO_PADRAO_MIN = 50;
const LIMITE_DA_AGENDA = 500;
const LIMITE_DO_PACIENTE = 100;

const PROIBIDO = err<ErroAgenda>({ tipo: "proibido" });
const NAO_ENCONTRADA = err<ErroAgenda>({ tipo: "nao_encontrada" });
const TRANSICAO_INVALIDA = err<ErroAgenda>({ tipo: "transicao_invalida" });

// ---------- Conflitos ----------

const LIMITE_PADRAO_POR_HORARIO = 4;
const LIMITE_DE_OCUPADAS = 5000;
const NOMES_DAS_RESTRICOES = ["appointment_patient_professional_no_overlap", "23P01"];

/** O banco recusou por causa da restrição de exclusão (dois salvamentos ao mesmo tempo). */
function ehViolacaoDeConflito(erro: unknown): boolean {
  const texto = erro instanceof Error ? `${erro.message} ${String(erro.cause ?? "")}` : String(erro);
  return NOMES_DAS_RESTRICOES.some((nome) => texto.includes(nome));
}

const sobrepoe = (a: Intervalo, b: Intervalo): boolean => a.startsAt < b.endsAt && b.startsAt < a.endsAt;

type Ocupacao = Intervalo & { patientId: string };

/** Maior número de consultas acontecendo ao mesmo tempo dentro do intervalo. */
function lotacaoMaxima(intervalo: Intervalo, choques: Ocupacao[]): number {
  // A lotação só sobe quando uma consulta começa: basta olhar esses instantes.
  const inicios = choques.map((c) => c.startsAt).filter((inicio) => inicio > intervalo.startsAt);
  return Math.max(
    ...[intervalo.startsAt, ...inicios].map(
      (instante) => choques.filter((c) => c.startsAt <= instante && instante < c.endsAt).length,
    ),
  );
}

function conflitoDoIntervalo(
  intervalo: Intervalo,
  ocupadas: Ocupacao[],
  regra: { patientId: string; limite: number },
): Conflito | null {
  const choques = ocupadas.filter((ocupada) => sobrepoe(intervalo, ocupada));
  if (choques.some((c) => c.patientId === regra.patientId)) {
    return { tipo: "paciente", startsAt: intervalo.startsAt };
  }
  if (lotacaoMaxima(intervalo, choques) >= regra.limite) {
    return { tipo: "lotado", startsAt: intervalo.startsAt };
  }
  return null;
}

/**
 * Enfileira as gravações na agenda de um profissional até o fim da transação.
 * Sem isso, dois admins salvando juntos contariam a mesma lotação e passariam do limite.
 */
async function travarAgendaDoProfissional(tx: Tx, professionalId: string): Promise<void> {
  // O ::text existe porque o Prisma não sabe ler o retorno void da função.
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${professionalId}))::text`;
}

async function limitePorHorario(tx: Tx): Promise<number> {
  const clinica = await tx.clinicSettings.findUnique({
    where: { id: "clinica" },
    select: { maxPatientsPerSlot: true },
  });
  return clinica?.maxPatientsPerSlot ?? LIMITE_PADRAO_POR_HORARIO;
}

/** Horários em que o profissional já está lotado ou em que o paciente já está marcado com ele. */
async function buscarConflitos(
  tx: Tx,
  quem: Participantes,
  intervalos: Intervalo[],
  ignorarId?: string,
): Promise<Conflito[]> {
  if (intervalos.length === 0) return [];

  const [limite, ocupadas] = await Promise.all([
    limitePorHorario(tx),
    tx.appointment.findMany({
      where: {
        id: ignorarId ? { not: ignorarId } : undefined,
        professionalId: quem.professionalId,
        status: { not: "CANCELADA" },
        OR: intervalos.map((i) => ({ startsAt: { lt: i.endsAt }, endsAt: { gt: i.startsAt } })),
      },
      select: { startsAt: true, endsAt: true, patientId: true },
      take: LIMITE_DE_OCUPADAS,
    }),
  ]);

  return intervalos
    .map((intervalo) => conflitoDoIntervalo(intervalo, ocupadas, { patientId: quem.patientId, limite }))
    .filter((conflito): conflito is Conflito => conflito !== null);
}

/** Roda a gravação e transforma a recusa do banco por conflito em um erro de negócio. */
async function comBloqueioDeConflito<T>(
  quem: Participantes,
  intervalos: Intervalo[],
  gravar: () => Promise<Result<T, ErroAgenda>>,
): Promise<Result<T, ErroAgenda>> {
  try {
    return await gravar();
  } catch (erro) {
    if (!ehViolacaoDeConflito(erro)) throw erro;

    const conflitos = await buscarConflitos(db, quem, intervalos);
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

async function participantesValidos(quem: Participantes): Promise<boolean> {
  const [paciente, profissional, sala] = await Promise.all([
    db.patient.count({ where: { id: quem.patientId, active: true, anonymizedAt: null } }),
    db.user.count({ where: { id: quem.professionalId, active: true, role: "PROFISSIONAL" } }),
    quem.roomId ? db.room.count({ where: { id: quem.roomId, active: true } }) : Promise.resolve(1),
  ]);
  return paciente === 1 && profissional === 1 && sala === 1;
}

/** Consulta que o ator pode ver: o profissional só enxerga as próprias. */
function buscarConsultaDoAtor(actor: Ator, id: string): Promise<Appointment | null> {
  return db.appointment.findFirst({
    where: { id, professionalId: actor.role === "PROFISSIONAL" ? actor.userId : undefined },
  });
}

const estaAtiva = (consulta: Appointment): boolean => STATUS_ATIVOS.includes(consulta.status);

// ---------- Comandos da equipe ----------

export async function criarConsulta(
  actor: Ator,
  input: NovaConsulta,
  agora: Date = new Date(),
): Promise<Result<Appointment, ErroAgenda>> {
  if (actor.role !== "ADMIN") return PROIBIDO;
  if (!(await participantesValidos(input))) return err({ tipo: "dados_invalidos" });

  const intervalo = { startsAt: input.startsAt, endsAt: somarMinutos(input.startsAt, await duracaoPadrao()) };

  return comBloqueioDeConflito(input, [intervalo], () =>
    db.$transaction(async (tx) => {
      await travarAgendaDoProfissional(tx, input.professionalId);
      const conflitos = await buscarConflitos(tx, input, [intervalo]);
      if (conflitos.length > 0) return err({ tipo: "conflito", conflitos });

      const consulta = await tx.appointment.create({
        data: {
          patientId: input.patientId,
          professionalId: input.professionalId,
          roomId: input.roomId,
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

/** Cria todas as consultas de uma série, ou nenhuma se alguma data conflitar ou estiver lotada. */
export async function criarSerie(
  actor: Ator,
  input: NovaSerie,
  agora: Date = new Date(),
): Promise<Result<{ seriesId: string; total: number }, ErroAgenda>> {
  if (actor.role !== "ADMIN") return PROIBIDO;
  if (!(await participantesValidos(input))) return err({ tipo: "dados_invalidos" });

  const intervalos = expandirRecorrencia({ ...input, duracaoMin: await duracaoPadrao() });
  if (intervalos.length === 0) return err({ tipo: "dados_invalidos" });

  return comBloqueioDeConflito(input, intervalos, () =>
    db.$transaction(async (tx) => {
      await travarAgendaDoProfissional(tx, input.professionalId);
      const conflitos = await buscarConflitos(tx, input, intervalos);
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
        data: intervalos.map((intervalo) => ({
          patientId: input.patientId,
          professionalId: input.professionalId,
          roomId: input.roomId,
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
        details: { total: intervalos.length },
      });
      await avisarSerieCriada(tx, { seriesId: serie.id, input, intervalos, agora });
      return ok({ seriesId: serie.id, total: intervalos.length });
    }),
  );
}

async function avisarSerieCriada(
  tx: Tx,
  dados: { seriesId: string; input: NovaSerie; intervalos: Intervalo[]; agora: Date },
): Promise<void> {
  const futuras = dados.intervalos.filter((intervalo) => intervalo.startsAt > dados.agora);
  const primeira = futuras.at(0);
  const ultima = futuras.at(-1);
  if (!primeira || !ultima) return;

  // Uma mensagem-resumo só: dezenas de avisos de uma vez pareceriam golpe.
  await enfileirarAviso(tx, {
    kind: "SERIE_CRIADA",
    dedupeKey: chaveSerie(dados.seriesId, "SERIE_CRIADA", dados.agora),
    patientId: dados.input.patientId,
    seriesId: dados.seriesId,
    summary: resumoDaSerie({
      diasDaSemana: dados.input.diasDaSemana,
      primeira: primeira.startsAt,
      ultima: ultima.startsAt,
    }),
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
  const quem = { ...atual, roomId: atual.roomId ?? undefined };

  return comBloqueioDeConflito(quem, [intervalo], () =>
    db.$transaction(async (tx) => {
      await travarAgendaDoProfissional(tx, quem.professionalId);
      const conflitos = await buscarConflitos(tx, quem, [intervalo], id);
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
  const atual = await buscarConsultaDoAtor(actor, id);
  if (!atual) return NAO_ENCONTRADA;
  if (!podeTransicionar(atual.status, status, { role: actor.role, agora, startsAt: atual.startsAt })) {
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

const INCLUIR_PROFISSIONAL = { professional: { select: { displayName: true } } } as const;

/** Primeira consulta ativa que ainda não terminou. */
export function proximaConsulta(patientId: string, agora: Date = new Date()) {
  return db.appointment.findFirst({
    where: { patientId, status: { in: STATUS_ATIVOS }, endsAt: { gt: agora } },
    orderBy: { startsAt: "asc" },
    include: INCLUIR_PROFISSIONAL,
  });
}

export function consultasFuturas(patientId: string, agora: Date = new Date()) {
  return db.appointment.findMany({
    where: { patientId, status: { in: STATUS_ATIVOS }, endsAt: { gt: agora } },
    orderBy: { startsAt: "asc" },
    include: INCLUIR_PROFISSIONAL,
    take: LIMITE_DO_PACIENTE,
  });
}

/** Consultas passadas ou canceladas, da mais recente para a mais antiga. Não é prontuário. */
export function historico(patientId: string, agora: Date = new Date()) {
  return db.appointment.findMany({
    where: { patientId, OR: [{ endsAt: { lte: agora } }, { status: "CANCELADA" }] },
    orderBy: { startsAt: "desc" },
    include: INCLUIR_PROFISSIONAL,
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

export type FiltroDaAgenda = { inicio: Date; fim: Date; professionalId?: string };

const INCLUIR_NA_AGENDA = {
  patient: { select: { id: true, name: true } },
  professional: { select: { id: true, name: true } },
  room: { select: { name: true } },
} as const;

export function agendaEntre(filtro: FiltroDaAgenda) {
  return db.appointment.findMany({
    where: {
      startsAt: { gte: filtro.inicio, lt: filtro.fim },
      professionalId: filtro.professionalId,
    },
    orderBy: [{ startsAt: "asc" }, { professionalId: "asc" }],
    include: INCLUIR_NA_AGENDA,
    take: LIMITE_DA_AGENDA,
  });
}

export type ConsultaDaAgenda = Awaited<ReturnType<typeof agendaEntre>>[number];

export function consultaComDetalhes(actor: Ator, id: string) {
  return db.appointment.findFirst({
    where: { id, professionalId: actor.role === "PROFISSIONAL" ? actor.userId : undefined },
    include: INCLUIR_NA_AGENDA,
  });
}
