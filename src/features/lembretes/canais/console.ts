import { maskPhoneForLog } from "@/lib/telefone";
import type { NotificationChannel, Recipient, ReminderMessage, SendResult } from "./tipos";

/**
 * Canal de desenvolvimento: mostra o lembrete no terminal em vez de enviar.
 * Em produção recusa, para um deploy sem NOTIFICATION_CHANNEL não marcar como "Enviado"
 * um lembrete que ninguém recebeu.
 */
export class ConsoleChannel implements NotificationChannel {
  readonly name = "console";

  constructor(private readonly nodeEnv: string) {}

  async send(message: ReminderMessage, recipient: Recipient): Promise<SendResult> {
    if (this.nodeEnv === "production") {
      return {
        status: "failed",
        error: "Canal console não envia em produção. Defina NOTIFICATION_CHANNEL.",
        retryable: false,
      };
    }
    const para = recipient.phone ? maskPhoneForLog(recipient.phone) : "sem celular próprio";
    console.log(`\n[Lembrete de desenvolvimento] para ${para}\n${message.body}\n`);
    return { status: "sent" };
  }
}
