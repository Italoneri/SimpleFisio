import type { NotificationChannel, SendResult } from "./tipos";

/**
 * Lembretes por SMS. Ainda não implementado.
 *
 * TODO(grupo): se o SMS for o canal escolhido:
 *  1. Reaproveite o provedor de SMS do login (src/features/auth/sms), que já tem a interface
 *     `SmsProvider.send(toE164, text)`: `await getSmsProvider().send(recipient.phone, message.body)`.
 *  2. Devolva { status: "sent" } em caso de sucesso e { status: "failed", retryable } em caso de
 *     erro (retryable = true para falha temporária do provedor).
 *  3. Lembre que cada SMS tem custo. Com dois lembretes por consulta, calcule o gasto mensal antes.
 *  4. Defina NOTIFICATION_CHANNEL="sms".
 */
export class SmsChannel implements NotificationChannel {
  readonly name = "sms";

  async send(): Promise<SendResult> {
    return { status: "failed", error: "Canal SMS não configurado (veja canais/sms.ts).", retryable: false };
  }
}
