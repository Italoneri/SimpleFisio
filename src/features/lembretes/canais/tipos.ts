/** Texto pronto para enviar. Montado em textos.ts: sem links e com o mínimo de dados. */
export type ReminderMessage = { title: string; body: string };

export type Recipient = { patientId: string; phone: string };

export type SendResult =
  | { status: "sent" }
  /** O paciente não tem como receber por este canal (ex.: não ativou as notificações). */
  | { status: "no_destination" }
  | { status: "failed"; error: string; retryable: boolean };

export type NomeDoCanal = "console" | "webpush" | "sms" | "whatsapp";

/**
 * Canal de envio dos lembretes. O grupo ainda não decidiu o canal definitivo, então tudo o que
 * sabe "como enviar" fica atrás desta interface. Para trocar de canal, mude NOTIFICATION_CHANNEL.
 *
 * `send` não deve lançar erro por falha de entrega: devolva { status: "failed" }.
 */
export interface NotificationChannel {
  readonly name: NomeDoCanal;
  send(message: ReminderMessage, recipient: Recipient): Promise<SendResult>;
}
