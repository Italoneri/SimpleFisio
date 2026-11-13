// Log estruturado em JSON, uma linha por evento.
// Nunca passe telefone completo, código OTP ou token: use maskPhoneForLog.

type Campos = Record<string, string | number | boolean | null | undefined>;
type Nivel = "debug" | "info" | "warn" | "error";

function escrever(nivel: Nivel, operation: string, campos: Campos = {}): void {
  const linha = JSON.stringify({ level: nivel, time: new Date().toISOString(), operation, ...campos });
  if (nivel === "error") console.error(linha);
  else if (nivel === "warn") console.warn(linha);
  else console.log(linha);
}

export const logger = {
  debug: (operation: string, campos?: Campos): void => escrever("debug", operation, campos),
  info: (operation: string, campos?: Campos): void => escrever("info", operation, campos),
  warn: (operation: string, campos?: Campos): void => escrever("warn", operation, campos),
  error: (operation: string, campos?: Campos): void => escrever("error", operation, campos),
};

export function mensagemDoErro(erro: unknown): string {
  return erro instanceof Error ? erro.message : String(erro);
}
