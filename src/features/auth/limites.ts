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
 * O bloqueio por chave torna "contar e registrar" atômico: sem ele, várias tentativas
 * simultâneas contariam o mesmo total e passariam todas juntas.
 */
export async function consumeRateLimit(
  chave: string,
  regra: RegraDeLimite,
  agora: Date = new Date(),
): Promise<boolean> {
  const keyHash = hashDaChave(chave);
  const desde = new Date(agora.getTime() - regra.windowMs);

  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${keyHash}, 0))::text`;
    const usadas = await tx.rateLimitEvent.count({
      where: { keyHash, createdAt: { gt: desde, lte: agora } },
    });
    if (usadas >= regra.max) return false;

    await tx.rateLimitEvent.create({ data: { keyHash, createdAt: agora } });
    return true;
  });
}

/**
 * Limite por IP. Quando o IP não é conhecido, este limite é pulado: juntar todos os acessos
 * numa chave única deixaria qualquer pessoa travar a entrada de todos os outros.
 * Nesses casos continuam valendo os limites por telefone e por e-mail.
 */
export async function consumirLimitePorIp(
  prefixo: string,
  ip: string | null,
  regra: RegraDeLimite,
  agora: Date = new Date(),
): Promise<boolean> {
  if (ip === null) return true;
  return consumeRateLimit(`${prefixo}:${ip}`, regra, agora);
}

/**
 * IP de quem fez a requisição, lido de X-Forwarded-For. Devolve nulo quando não dá para confiar.
 * Cada proxy acrescenta um IP à DIREITA da lista; o que vem à esquerda é escrito pelo próprio
 * cliente e pode ser forjado. Por isso contamos a partir da direita, pulando só os proxies que
 * são nossos (TRUSTED_PROXY_HOPS). Sem proxy configurado, o cabeçalho inteiro é ignorado.
 */
export function ipDoCliente(xForwardedFor: string | null, proxiesConfiaveis: number): string | null {
  if (proxiesConfiaveis <= 0) return null;

  const saltos = (xForwardedFor ?? "")
    .split(",")
    .map((salto) => salto.trim())
    .filter((salto) => salto !== "");
  return saltos.at(-proxiesConfiaveis) ?? null;
}
