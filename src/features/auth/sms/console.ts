import { maskPhoneForLog } from "@/lib/telefone";
import type { SmsProvider } from "./SmsProvider";

/**
 * Só para desenvolvimento e demonstração: em vez de enviar SMS, mostra a mensagem no terminal.
 * Recusa rodar em produção, para o código de entrada nunca ir parar em logs de servidor.
 */
export class ConsoleSmsProvider implements SmsProvider {
  constructor(private readonly nodeEnv: string) {}

  async send(toE164: string, text: string): Promise<void> {
    if (this.nodeEnv === "production") {
      throw new Error("ConsoleSmsProvider não pode ser usado em produção. Configure SMS_PROVIDER.");
    }
    console.log(`\n[SMS de desenvolvimento] para ${maskPhoneForLog(toE164)}\n${text}\n`);
  }
}
