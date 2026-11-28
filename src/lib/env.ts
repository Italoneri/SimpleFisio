import { z } from "zod";

const vazioComoAusente = (valor: unknown): unknown => (valor === "" ? undefined : valor);

const esquema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  OTP_PEPPER: z.string().min(32),
  CRON_SECRET: z.string().min(16),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  NOTIFICATION_CHANNEL: z.enum(["console", "webpush"]).default("console"),
  VAPID_PUBLIC_KEY: z.preprocess(vazioComoAusente, z.string().optional()),
  VAPID_PRIVATE_KEY: z.preprocess(vazioComoAusente, z.string().optional()),
  VAPID_SUBJECT: z.preprocess(vazioComoAusente, z.string().optional()),
});

export type Env = z.infer<typeof esquema>;

/**
 * Variáveis que não estão no esquema são ignoradas: um deploy antigo que ainda tenha
 * SMS_PROVIDER no .env continua subindo.
 */
export function lerEnv(origem: Record<string, string | undefined>): Env {
  const resultado = esquema.safeParse(origem);
  if (resultado.success) return resultado.data;

  const campos = resultado.error.issues.map((i) => i.path.join(".")).join(", ");
  throw new Error(`Variáveis de ambiente ausentes ou inválidas: ${campos}. Confira o arquivo .env.`);
}

export const env: Env = lerEnv(process.env);
