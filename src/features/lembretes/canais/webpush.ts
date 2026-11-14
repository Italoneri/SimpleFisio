import { sendNotification } from "web-push";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { logger, mensagemDoErro } from "@/lib/logger";
import type { NotificationChannel, Recipient, ReminderMessage, SendResult } from "./tipos";

export type Inscricao = { endpoint: string; p256dh: string; auth: string };

/** Entrega um push a um aparelho. Lança erro com `statusCode` quando o serviço de push recusa. */
export type EnviarPush = (inscricao: Inscricao, payload: string) => Promise<void>;

const TIMEOUT_MS = 10_000;
const UM_DIA_EM_SEGUNDOS = 86_400;
const INSCRICAO_INEXISTENTE = [404, 410];

type Entrega = "entregue" | "inscricao_vencida" | "falhou";

function statusDoErro(erro: unknown): number | undefined {
  if (typeof erro !== "object" || erro === null || !("statusCode" in erro)) return undefined;
  return typeof erro.statusCode === "number" ? erro.statusCode : undefined;
}

/** Envio real, com a biblioteca web-push e as chaves VAPID do ambiente. */
export function criarEnvioVapid(): EnviarPush | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) return null;

  const vapidDetails = {
    subject: env.VAPID_SUBJECT,
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
  };
  return async (inscricao, payload) => {
    await sendNotification(
      { endpoint: inscricao.endpoint, keys: { p256dh: inscricao.p256dh, auth: inscricao.auth } },
      payload,
      { vapidDetails, timeout: TIMEOUT_MS, TTL: UM_DIA_EM_SEGUNDOS },
    );
  };
}

/**
 * Web Push: gratuito, entregue pelo navegador ao aplicativo instalado (PWA).
 * No iPhone só funciona com o aplicativo na tela de início (iOS 16.4 ou mais novo).
 */
export class WebPushChannel implements NotificationChannel {
  readonly name = "webpush";

  constructor(private readonly enviar: EnviarPush | null = criarEnvioVapid()) {}

  async send(message: ReminderMessage, recipient: Recipient): Promise<SendResult> {
    if (!this.enviar) {
      return { status: "failed", error: "Chaves VAPID não configuradas.", retryable: false };
    }
    const enviar = this.enviar;

    const inscricoes = await db.pushSubscription.findMany({
      where: { patientId: recipient.patientId },
      take: 20,
    });
    const payload = JSON.stringify(message);
    const entregas = await Promise.all(inscricoes.map((inscricao) => this.entregar(enviar, inscricao, payload)));

    if (entregas.includes("entregue")) return { status: "sent" };
    if (entregas.includes("falhou")) {
      return { status: "failed", error: "Serviço de push indisponível.", retryable: true };
    }
    return { status: "no_destination" };
  }

  private async entregar(
    enviar: EnviarPush,
    inscricao: Inscricao & { id: string },
    payload: string,
  ): Promise<Entrega> {
    try {
      await enviar(inscricao, payload);
      return "entregue";
    } catch (erro) {
      const status = statusDoErro(erro);
      if (status !== undefined && INSCRICAO_INEXISTENTE.includes(status)) {
        // O navegador cancelou a inscrição (aplicativo desinstalado ou permissão retirada).
        await db.pushSubscription.deleteMany({ where: { id: inscricao.id } });
        return "inscricao_vencida";
      }
      logger.warn("lembretes.webpush", { status: status ?? null, erro: mensagemDoErro(erro) });
      return "falhou";
    }
  }
}
