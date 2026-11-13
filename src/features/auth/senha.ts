import { hash, verify } from "@node-rs/argon2";
import { logger, mensagemDoErro } from "@/lib/logger";

// Parâmetros mínimos recomendados pela OWASP para argon2id (o algoritmo padrão da biblioteca).
const OPCOES = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(senha: string): Promise<string> {
  return hash(senha, OPCOES);
}

export async function verifyPassword(hashGuardado: string, senha: string): Promise<boolean> {
  try {
    return await verify(hashGuardado, senha);
  } catch (erro) {
    // A biblioteca lança erro quando o hash guardado está corrompido; para o login isso é "senha errada".
    logger.warn("auth.verifyPassword", { motivo: "hash inválido", erro: mensagemDoErro(erro) });
    return false;
  }
}
