import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { err, ok, type Result } from "@/lib/result";
import { consumeRateLimit, consumirLimitePorIp, LIMITES } from "./limites";
import { hashPassword, verifyPassword } from "./senha";

export type LoginStaffError = "invalid" | "rate_limited";

// Conferir a senha contra um hash qualquer quando o e-mail não existe mantém o tempo de
// resposta parecido, para não revelar quais e-mails têm conta.
let hashDeDisfarce: Promise<string> | undefined;
const obterHashDeDisfarce = (): Promise<string> => (hashDeDisfarce ??= hashPassword("senha-de-disfarce"));

/**
 * Ponto de extensão para 2FA. Quando o segundo fator for implementado, o login deve parar aqui
 * e pedir o código antes de criar a sessão. Hoje ninguém tem 2FA ativo.
 */
export function secondFactorRequired(user: { twoFactorEnabled: boolean }): boolean {
  void user;
  return false;
}

export async function loginStaff(
  input: { email: string; password: string; ip: string | null },
  agora: Date = new Date(),
): Promise<Result<{ userId: string }, LoginStaffError>> {
  const email = input.email.trim().toLowerCase();
  const dentroDoLimite =
    (await consumeRateLimit(`login:email:${email}`, LIMITES.loginPorEmail, agora)) &&
    (await consumirLimitePorIp("login:ip", input.ip, LIMITES.loginPorIp, agora));
  if (!dentroDoLimite) {
    logger.warn("auth.loginStaff", { motivo: "rate_limited" });
    return err("rate_limited");
  }

  const user = await db.user.findUnique({ where: { email } });
  const senhaConfere = await verifyPassword(user?.passwordHash ?? (await obterHashDeDisfarce()), input.password);
  if (!user || !user.active || !senhaConfere) return err("invalid");
  if (secondFactorRequired(user)) return err("invalid");

  logger.info("auth.loginStaff", { userId: user.id, resultado: "ok" });
  return ok({ userId: user.id });
}
