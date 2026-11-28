/** Texto pronto para enviar. Montado em textos.ts: sem links e com o mínimo de dados. */
export type ReminderMessage = { title: string; body: string };

/** `phone` é nulo quando o paciente não tem celular próprio e só os responsáveis recebem. */
export type Recipient = { patientId: string; phone: string | null };

export type SendResult =
  | { status: "sent" }
  /** O paciente não tem como receber por este canal (ex.: não ativou as notificações). */
  | { status: "no_destination" }
  | { status: "failed"; error: string; retryable: boolean };

/** A clínica não terá nada que gere custo: sem SMS e sem API de WhatsApp. */
export type NomeDoCanal = "console" | "webpush";

/**
 * Canal de envio dos lembretes. Tudo o que sabe "como enviar" fica atrás desta interface.
 * Para trocar de canal, mude NOTIFICATION_CHANNEL.
 *
 * `send` não deve lançar erro por falha de entrega: devolva { status: "failed" }.
 */
export interface NotificationChannel {
  readonly name: NomeDoCanal;
  send(message: ReminderMessage, recipient: Recipient): Promise<SendResult>;
}
