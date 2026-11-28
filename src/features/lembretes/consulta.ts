import { logger, mensagemDoErro } from "@/lib/logger";
import { db } from "@/lib/db";
import type { ReminderKind, ReminderStatus } from "@/generated/prisma/client";
import { processarPendentes } from "./job";

export const LEMBRETES_POR_PAGINA = 30;

export const ROTULO_DO_TIPO: Record<ReminderKind, string> = {
  LEMBRETE: "Lembrete",
  CRIADA: "Consulta marcada",
  REMARCADA: "Consulta remarcada",
  CANCELADA: "Consulta cancelada",
  SERIE_CRIADA: "Série marcada",
  SERIE_CANCELADA: "Série cancelada",
  ATENDIMENTO_SUSPENSO: "Atendimento suspenso",
};

export const ROTULO_DO_ENVIO: Record<ReminderStatus, string> = {
  PENDENTE: "Aguardando envio",
  ENVIANDO: "Enviando",
  ENVIADO: "Enviado",
  SEM_DESTINO: "Paciente sem canal ativo",
  FALHOU: "Falhou",
  IGNORADO: "Não enviado (não fazia mais sentido)",
};

const STATUS_VALIDOS = Object.keys(ROTULO_DO_ENVIO);

export function lerStatus(parametro: string | string[] | undefined): ReminderStatus | undefined {
  const valido = (valor: string): valor is ReminderStatus => STATUS_VALIDOS.includes(valor);
  return typeof parametro === "string" && valido(parametro) ? parametro : undefined;
}

/** Log de envios para o admin (RF02), do mais recente para o mais antigo. */
export async function listarLembretes(filtro: { pagina: number; status?: ReminderStatus }) {
  const where = { status: filtro.status };
  const [itens, total] = await Promise.all([
    db.reminder.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (Math.max(filtro.pagina, 1) - 1) * LEMBRETES_POR_PAGINA,
      take: LEMBRETES_POR_PAGINA,
      include: { patient: { select: { id: true, name: true } } },
    }),
    db.reminder.count({ where }),
  ]);
  return { itens, total, paginas: Math.max(Math.ceil(total / LEMBRETES_POR_PAGINA), 1) };
}

/**
 * Tenta enviar na hora os avisos que acabaram de entrar na fila (consulta criada, remarcada ou
 * cancelada). Se falhar, nada se perde: o job periódico envia depois.
 */
export async function enviarAvisosAgora(): Promise<void> {
  try {
    await processarPendentes();
  } catch (erro) {
    logger.error("lembretes.enviarAvisosAgora", { erro: mensagemDoErro(erro) });
  }
}
