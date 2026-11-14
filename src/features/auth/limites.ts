import { createHash } from "node:crypto";
import { db } from "@/lib/db";

export type RegraDeLimite = { max: number; windowMs: number };

const MINUTO = 60_000;

export const LIMITES = {
  otpPorTelefone: { max: 3, windowMs: 15 * MINUTO },
  otpPorIp: { max: 10, windowMs: 60 * MINUTO },
  loginPorEmail: { max: 5, windowMs: 15 * MINUTO },
  loginPorIp: { max: 20, windowMs: 15 * MINUTO },
} as const satisfies Record<string, RegraDeLimite>;

const hashDaChave = (chave: string): string => createHash("sha256").update(chave).digest("hex");

/**
 * Registra uma tentativa e diz se ela cabe no limite.
 * A contagem fica no Postgres para funcionar em ambiente serverless sem Redis.
 */
export async function consumeRateLimit(
  chave: string,
  regra: RegraDeLimite,
  agora: Date = new Date(),
): Promise<boolean> {
  const keyHash = hashDaChave(chave);
  const desde = new Date(agora.getTime() - regra.windowMs);
  const usadas = await db.rateLimitEvent.count({
    where: { keyHash, createdAt: { gt: desde, lte: agora } },
  });
  if (usadas >= regra.max) return false;

  await db.rateLimitEvent.create({ data: { keyHash, createdAt: agora } });
  return true;
}
