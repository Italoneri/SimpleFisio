import type { Tx } from "@/lib/db";
import type { ReminderKind } from "@/generated/prisma/client";

// A chave de deduplicação é o que impede o mesmo aviso de sair duas vezes.
// O horário de início faz parte dela: remarcar gera avisos novos, repetir a mesma ação não.

export const chaveLembrete = (appointmentId: string, offsetMin: number, startsAt: Date): string =>
  `${appointmentId}:LEMBRETE:${offsetMin}:${startsAt.toISOString()}`;

export const chaveEvento = (appointmentId: string, kind: ReminderKind, startsAt: Date): string =>
  `${appointmentId}:${kind}:${startsAt.toISOString()}`;

export const chaveSerie = (seriesId: string, kind: ReminderKind, quando: Date): string =>
  `${seriesId}:${kind}:${quando.toISOString()}`;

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
