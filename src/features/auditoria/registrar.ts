import type { Tx } from "@/lib/db";

type Detalhes = Record<string, string | number | boolean | null>;

export type EntradaDeAuditoria = {
  actorUserId: string;
  /** "entidade.verbo", por exemplo "consulta.criar". */
  action: string;
  entityType: string;
  entityId: string;
  /** Nunca inclua telefone completo, código ou token. */
  details?: Detalhes;
};

/** Registra quem fez o quê (RNF01). Deve rodar na mesma transação da mudança. */
export async function registrarAuditoria(tx: Tx, entrada: EntradaDeAuditoria): Promise<void> {
  await tx.auditLog.create({ data: { ...entrada, details: entrada.details ?? {} } });
}
