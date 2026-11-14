import { maskPhoneForLog } from "@/lib/telefone";
import type { NotificationChannel, Recipient, ReminderMessage, SendResult } from "./tipos";

/** Canal de desenvolvimento: mostra o lembrete no terminal em vez de enviar. */
export class ConsoleChannel implements NotificationChannel {
  readonly name = "console";

  async send(message: ReminderMessage, recipient: Recipient): Promise<SendResult> {
    console.log(`\n[Lembrete de desenvolvimento] para ${maskPhoneForLog(recipient.phone)}\n${message.body}\n`);
    return { status: "sent" };
  }
}
