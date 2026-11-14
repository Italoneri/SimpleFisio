import type { NotificationChannel, SendResult } from "./tipos";

/**
 * Lembretes pela API oficial do WhatsApp Business (Cloud API da Meta). Ainda não implementado.
 *
 * TODO(grupo): se o WhatsApp for o canal escolhido:
 *  1. Crie a conta no WhatsApp Business Platform e registre o número OFICIAL da clínica (o mesmo
 *     mostrado em "Como saber se é mesmo a clínica?").
 *  2. Mensagens iniciadas pela clínica precisam de MODELOS aprovados pela Meta. Cadastre um modelo
 *     para cada texto de textos.ts (lembrete, criada, remarcada, cancelada, série), sem links.
 *  3. Adicione WHATSAPP_TOKEN e WHATSAPP_PHONE_ID em src/lib/env.ts e no .env.example.
 *  4. Envie com `fetch` para `https://graph.facebook.com/v<versão>/<PHONE_ID>/messages`, com
 *     timeout (`AbortSignal.timeout(10_000)`), usando o modelo e as variáveis (primeiro nome, dia, hora).
 *  5. Resposta 4xx de número sem WhatsApp → { status: "no_destination" }; 429/5xx → failed retryable.
 *  6. Defina NOTIFICATION_CHANNEL="whatsapp".
 *
 * Não use bibliotecas não oficiais (WhatsApp Web): o número pode ser banido.
 */
export class WhatsAppChannel implements NotificationChannel {
  readonly name = "whatsapp";

  async send(): Promise<SendResult> {
    return {
      status: "failed",
      error: "Canal WhatsApp não configurado (veja canais/whatsapp.ts).",
      retryable: false,
    };
  }
}
