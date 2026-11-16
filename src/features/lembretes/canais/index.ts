import { env } from "@/lib/env";
import { ConsoleChannel } from "./console";
import { SmsChannel } from "./sms";
import type { NomeDoCanal, NotificationChannel } from "./tipos";
import { WebPushChannel } from "./webpush";
import { WhatsAppChannel } from "./whatsapp";

const CANAIS: Record<NomeDoCanal, () => NotificationChannel> = {
  console: () => new ConsoleChannel(env.NODE_ENV),
  webpush: () => new WebPushChannel(),
  sms: () => new SmsChannel(),
  whatsapp: () => new WhatsAppChannel(),
};

/** Canal ativo, escolhido pela variável de ambiente NOTIFICATION_CHANNEL. */
export function getChannel(): NotificationChannel {
  return CANAIS[env.NOTIFICATION_CHANNEL]();
}
