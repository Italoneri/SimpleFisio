import { env } from "@/lib/env";
import { FileSmsProvider } from "./arquivo";
import { ConsoleSmsProvider } from "./console";
import { HttpSmsProvider } from "./http";
import type { SmsProvider } from "./SmsProvider";

const PROVEDORES = {
  console: () => new ConsoleSmsProvider(env.NODE_ENV),
  http: () => new HttpSmsProvider(),
  arquivo: () => new FileSmsProvider(env.NODE_ENV, env.SMS_FILE_PATH),
} as const satisfies Record<typeof env.SMS_PROVIDER, () => SmsProvider>;

export function getSmsProvider(): SmsProvider {
  return PROVEDORES[env.SMS_PROVIDER]();
}
