import { z } from "zod";

const vazioComoAusente = (valor: unknown): unknown => (valor === "" ? undefined : valor);

const esquema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  SESSION_SECRET: z.string().min(32),
  OTP_PEPPER: z.string().min(32),
  CRON_SECRET: z.string().min(16),
  TRUSTED_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(1),
  SMS_PROVIDER: z.enum(["console", "http", "arquivo"]).default("console"),
  SMS_FILE_PATH: z.preprocess(vazioComoAusente, z.string().default(".e2e/sms.json")),
  NOTIFICATION_CHANNEL: z.enum(["console", "webpush", "sms", "whatsapp"]).default("console"),
  VAPID_PUBLIC_KEY: z.preprocess(vazioComoAusente, z.string().optional()),
  VAPID_PRIVATE_KEY: z.preprocess(vazioComoAusente, z.string().optional()),
  VAPID_SUBJECT: z.preprocess(vazioComoAusente, z.string().optional()),
});

export type Env = z.infer<typeof esquema>;

function carregar(): Env {
  const resultado = esquema.safeParse(process.env);
  if (resultado.success) return resultado.data;

  const campos = resultado.error.issues.map((i) => i.path.join(".")).join(", ");
  throw new Error(`Variáveis de ambiente ausentes ou inválidas: ${campos}. Confira o arquivo .env.`);
}

export const env: Env = carregar();
