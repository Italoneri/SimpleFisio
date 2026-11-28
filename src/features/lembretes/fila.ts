import type { Tx } from "@/lib/db";
import type { ReminderKind } from "@/generated/prisma/client";

// A chave de deduplicação é o que impede o mesmo aviso de sair duas vezes.
// O horário de início faz parte dela: remarcar gera avisos novos, repetir a mesma ação não.

export const chaveLembrete = (appointmentId: string, offsetMin: number, startsAt: Date): string =>
  `${appointmentId}:LEMBRETE:${offsetMin}:${startsAt.toISOString()}`;

export const chaveEvento = (appointmentId: string, kind: ReminderKind, startsAt: Date): string =>
  `${appointmentId}:${kind}:${startsAt.toISOString()}`;

/**
 * Remarcação leva também o momento da ação: se a consulta vai de A para B, volta para A e vai
 * de novo para B, a última ida para B precisa de aviso próprio, senão o paciente fica com A.
 */
export const chaveRemarcacao = (appointmentId: string, novoInicio: Date, remarcadaEm: Date): string =>
  `${chaveEvento(appointmentId, "REMARCADA", novoInicio)}:${remarcadaEm.toISOString()}`;

export const chaveSerie = (seriesId: string, kind: ReminderKind, quando: Date): string =>
  `${seriesId}:${kind}:${quando.toISOString()}`;

/** Um aviso por paciente e por suspensão, mesmo que ele tenha várias consultas no intervalo. */
export const chaveSuspensao = (suspensionId: string, patientId: string): string =>
  `suspensao:${suspensionId}:${patientId}`;

export type NovoAviso = {
  kind: ReminderKind;
  dedupeKey: string;
  patientId: string;
  scheduledFor: Date;
  appointmentId?: string;
  seriesId?: string;
  summary?: string;
};

/** Coloca um aviso na fila (padrão outbox), na mesma transação da mudança que o causou. */
export async function enfileirarAviso(tx: Tx, aviso: NovoAviso): Promise<void> {
  await tx.reminder.createMany({ data: [aviso], skipDuplicates: true });
}
