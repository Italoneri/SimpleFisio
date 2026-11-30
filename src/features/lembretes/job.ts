import { STATUS_ATIVOS } from "@/features/agenda/status";
import { somarMinutos } from "@/lib/datas";
import { db } from "@/lib/db";
import { logger, mensagemDoErro } from "@/lib/logger";
import type { Prisma } from "@/generated/prisma/client";
import { getChannel } from "./canais";
import type { NotificationChannel, SendResult } from "./canais/tipos";
import { chaveLembrete } from "./fila";
import { montarTexto, type DadosDoTexto } from "./textos";

export type ResumoDoJob = { enviados: number; semDestino: number; falhas: number; ignorados: number };

const MAX_TENTATIVAS = 3;
const ATRASO_MAXIMO_MIN = 60;
const TRAVADO_APOS_MIN = 15;
const LIMPAR_APOS_MIN = 24 * 60;
const LOTE = 200;
const ENVIOS_EM_PARALELO = 5;
const ANTECEDENCIAS_PADRAO = [1440, 120];

const COM_DADOS = {
  appointment: true,
  patient: { include: { _count: { select: { guardians: true } } } },
  suspension: { select: { id: true, startsAt: true, endsAt: true, loteId: true } },
} satisfies Prisma.ReminderInclude;
type Aviso = Prisma.ReminderGetPayload<{ include: typeof COM_DADOS }>;

// ---------- 1. Criar os lembretes que entraram na janela ----------

/**
 * Para cada antecedência configurada (padrão: 24 h e 2 h), cria a linha PENDENTE das consultas
 * que começam dentro da janela. A chave única impede duplicar, mesmo com dois jobs ao mesmo tempo.
 */
async function criarLembretesDaJanela(agora: Date): Promise<void> {
  const clinica = await db.clinicSettings.findUnique({ where: { id: "clinica" } });
  const antecedencias = clinica?.reminderOffsetsMinutes ?? ANTECEDENCIAS_PADRAO;

  for (const antecedencia of antecedencias) {
    const consultas = await db.appointment.findMany({
      where: {
        status: { in: STATUS_ATIVOS },
        // Quem avisou que não vai não recebe lembrete; se mudar de ideia, volta a receber.
        OR: [{ patientResponse: null }, { patientResponse: "VAI" }],
        startsAt: { gt: agora, lte: somarMinutos(agora, antecedencia) },
      },
      select: { id: true, patientId: true, startsAt: true },
      take: LOTE * 5,
    });
    await db.reminder.createMany({
      data: consultas.map((consulta) => ({
        kind: "LEMBRETE" as const,
        dedupeKey: chaveLembrete(consulta.id, antecedencia, consulta.startsAt),
        patientId: consulta.patientId,
        appointmentId: consulta.id,
        scheduledFor: somarMinutos(consulta.startsAt, -antecedencia),
      })),
      skipDuplicates: true,
    });
  }
}

// ---------- 2. Decidir se o aviso ainda faz sentido ----------

const DE_SERIE = ["SERIE_CRIADA", "SERIE_CANCELADA"];

function motivoDoLembrete(aviso: Aviso, consulta: NonNullable<Aviso["appointment"]>, agora: Date): string | null {
  if (consulta.patientResponse === "NAO_VAI") return "paciente avisou que não vai";
  // Evita o "lembrete de 24 h" junto com o aviso de uma consulta marcada para o dia seguinte.
  if (aviso.scheduledFor < consulta.scheduledAt) return "consulta marcada depois do horário do lembrete";
  if (agora > somarMinutos(aviso.scheduledFor, ATRASO_MAXIMO_MIN)) return "lembrete atrasado demais";
  return null;
}

/** Devolve por que o aviso não deve sair, ou nulo se deve ser enviado. */
function motivoParaIgnorar(aviso: Aviso, agora: Date): string | null {
  const { patient, appointment } = aviso;
  // Paciente sem celular próprio pode ter responsável: o aviso vai para os aparelhos inscritos.
  if (!patient.active || patient.anonymizedAt || !patient.name) return "paciente removido";
  // Sem consulta ligada: o aviso de suspensão vale para todas as consultas do paciente no intervalo.
  if (aviso.kind === "ATENDIMENTO_SUSPENSO") return aviso.suspension ? null : "suspensão removida";
  if (DE_SERIE.includes(aviso.kind)) return null;
  if (!appointment) return "consulta removida";
  if (aviso.kind === "CANCELADA") return null;

  if (!STATUS_ATIVOS.includes(appointment.status)) return "consulta não está mais ativa";
  if (appointment.startsAt <= agora) return "consulta já começou";
  // A chave termina com o horário de início: se não bate mais, a consulta foi remarcada.
  if (!aviso.dedupeKey.endsWith(appointment.startsAt.toISOString())) return "consulta remarcada";
  return aviso.kind === "LEMBRETE" ? motivoDoLembrete(aviso, appointment, agora) : null;
}

// ---------- 3. Enviar ----------

const LIMITE_DE_CANCELADAS_NO_AVISO = 100;

/** Dias do lote em que o paciente perdeu consulta, e quantas ("Suas consultas foram canceladas"). */
async function dadosDaSuspensao(aviso: Aviso): Promise<DadosDoTexto["suspensao"]> {
  const { suspension } = aviso;
  if (!suspension) return undefined;
  const canceladas = await db.appointment.findMany({
    where: { patientId: aviso.patientId, suspension: { loteId: suspension.loteId } },
    select: { suspension: { select: { startsAt: true, endsAt: true } } },
    take: LIMITE_DE_CANCELADAS_NO_AVISO,
  });
  const dias = canceladas.flatMap((consulta) => (consulta.suspension ? [consulta.suspension] : []));
  const porInicio = new Map([suspension, ...dias].map((dia) => [dia.startsAt.getTime(), dia] as const));
  const intervalos = [...porInicio.values()]
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .map(({ startsAt, endsAt }) => ({ startsAt, endsAt }));
  return { intervalos, consultas: canceladas.length };
}

async function enviarComSeguranca(canal: NotificationChannel, aviso: Aviso, agora: Date): Promise<SendResult> {
  const [clinica, suspensao] = await Promise.all([
    db.clinicSettings.findUnique({ where: { id: "clinica" }, select: { clinicName: true } }),
    dadosDaSuspensao(aviso),
  ]);
  const mensagem = montarTexto(aviso.kind, {
    nomeDoPaciente: aviso.patient.name ?? "",
    clinicName: clinica?.clinicName ?? "clínica",
    startsAt: aviso.appointment?.startsAt,
    resumo: aviso.summary ?? undefined,
    agora,
    terceiraPessoa: aviso.patient._count.guardians > 0,
    suspensao,
  });
  try {
    return await canal.send(mensagem, { patientId: aviso.patientId, phone: aviso.patient.phone });
  } catch (erro) {
    // Um canal com defeito não pode derrubar o job nem travar os outros avisos.
    return { status: "failed", error: mensagemDoErro(erro), retryable: true };
  }
}

type Desfecho = keyof ResumoDoJob;

async function registrarResultado(
  aviso: Aviso,
  resultado: SendResult,
  canal: string,
  agora: Date,
): Promise<Desfecho> {
  if (resultado.status === "sent") {
    await db.reminder.update({ where: { id: aviso.id }, data: { status: "ENVIADO", channel: canal, sentAt: agora, error: null } });
    return "enviados";
  }
  if (resultado.status === "no_destination") {
    await db.reminder.update({ where: { id: aviso.id }, data: { status: "SEM_DESTINO", channel: canal } });
    return "semDestino";
  }
  const tentarDeNovo = resultado.retryable && aviso.attempts + 1 < MAX_TENTATIVAS;
  await db.reminder.update({
    where: { id: aviso.id },
    data: { status: tentarDeNovo ? "PENDENTE" : "FALHOU", channel: canal, error: resultado.error.slice(0, 300) },
  });
  logger.warn("lembretes.envio", { reminderId: aviso.id, canal, tentarDeNovo, erro: resultado.error });
  return "falhas";
}

/**
 * Processa um aviso. Só quem conseguir trocar a linha de PENDENTE para ENVIANDO segue adiante:
 * é isso que garante que o mesmo aviso nunca seja enviado duas vezes.
 */
async function processarAviso(aviso: Aviso, canal: NotificationChannel, agora: Date): Promise<Desfecho | null> {
  const reservado = await db.reminder.updateMany({
    where: { id: aviso.id, status: "PENDENTE" },
    data: { status: "ENVIANDO", claimedAt: agora, attempts: { increment: 1 } },
  });
  if (reservado.count === 0) return null;

  const motivo = motivoParaIgnorar(aviso, agora);
  if (motivo) {
    await db.reminder.update({ where: { id: aviso.id }, data: { status: "IGNORADO", error: motivo } });
    return "ignorados";
  }
  const resultado = await enviarComSeguranca(canal, aviso, agora);
  return registrarResultado(aviso, resultado, canal.name, agora);
}

/** Envia os avisos pendentes cujo horário já chegou. Pode ser chamada por vários processos ao mesmo tempo. */
export async function processarPendentes(
  agora: Date = new Date(),
  canal: NotificationChannel = getChannel(),
): Promise<ResumoDoJob> {
  const pendentes = await db.reminder.findMany({
    where: { status: "PENDENTE", scheduledFor: { lte: agora } },
    orderBy: { scheduledFor: "asc" },
    include: COM_DADOS,
    take: LOTE,
  });

  const resumo: ResumoDoJob = { enviados: 0, semDestino: 0, falhas: 0, ignorados: 0 };
  for (let inicio = 0; inicio < pendentes.length; inicio += ENVIOS_EM_PARALELO) {
    const grupo = pendentes.slice(inicio, inicio + ENVIOS_EM_PARALELO);
    const desfechos = await Promise.all(grupo.map((aviso) => processarAviso(aviso, canal, agora)));
    for (const desfecho of desfechos) {
      if (desfecho) resumo[desfecho] += 1;
    }
  }
  return resumo;
}

// ---------- 4. Manutenção ----------

/**
 * Um envio que ficou em ENVIANDO (processo caiu no meio) não é reenviado: não dá para saber
 * se a mensagem saiu, e na dúvida o sistema prefere não mandar duas vezes.
 */
async function encerrarEnviosTravados(agora: Date): Promise<void> {
  const { count } = await db.reminder.updateMany({
    where: { status: "ENVIANDO", claimedAt: { lt: somarMinutos(agora, -TRAVADO_APOS_MIN) } },
    data: { status: "FALHOU", error: "envio interrompido; não reenviado para evitar duplicidade" },
  });
  if (count > 0) logger.warn("lembretes.travados", { count });
}

async function limparDadosVencidos(agora: Date): Promise<void> {
  const limite = somarMinutos(agora, -LIMPAR_APOS_MIN);
  await Promise.all([
    db.otpChallenge.deleteMany({ where: { createdAt: { lt: limite } } }),
    db.rateLimitEvent.deleteMany({ where: { createdAt: { lt: limite } } }),
    db.session.deleteMany({ where: { expiresAt: { lt: agora } } }),
  ]);
}

/** Uma rodada completa do agendador. Chamada pela rota de cron a cada poucos minutos. */
export async function executarJob(
  agora: Date = new Date(),
  canal: NotificationChannel = getChannel(),
): Promise<ResumoDoJob> {
  const inicio = Date.now();
  await encerrarEnviosTravados(agora);
  await criarLembretesDaJanela(agora);
  const resumo = await processarPendentes(agora, canal);
  await limparDadosVencidos(agora);

  logger.info("lembretes.job", { ...resumo, canal: canal.name, durationMs: Date.now() - inicio });
  return resumo;
}
