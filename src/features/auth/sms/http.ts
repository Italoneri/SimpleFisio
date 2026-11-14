import type { SmsProvider } from "./SmsProvider";

/**
 * Adapter para um provedor real de SMS (Twilio, Zenvia, AWS SNS…). Ainda não implementado.
 *
 * TODO(grupo): quando o provedor for escolhido:
 *  1. Adicione as credenciais em `src/lib/env.ts` e no `.env.example` (ex.: SMS_API_URL, SMS_API_KEY).
 *  2. Faça a chamada HTTP aqui com `fetch`, sempre com timeout (`AbortSignal.timeout(10_000)`).
 *  3. Lance erro se a resposta não for 2xx, sem incluir o texto do SMS nem o telefone completo na mensagem.
 *  4. Defina SMS_PROVIDER="http" no ambiente.
 */
export class HttpSmsProvider implements SmsProvider {
  async send(): Promise<void> {
    throw new Error("Provedor de SMS real ainda não configurado (veja src/features/auth/sms/http.ts).");
  }
}
