import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { SmsProvider } from "./SmsProvider";

/**
 * Só para os testes de ponta a ponta: grava a última mensagem num arquivo, de onde o teste lê o código.
 * Como o provider de console, recusa rodar em produção.
 */
export class FileSmsProvider implements SmsProvider {
  constructor(
    private readonly nodeEnv: string,
    private readonly caminho: string,
  ) {}

  async send(toE164: string, text: string): Promise<void> {
    if (this.nodeEnv === "production") {
      throw new Error("FileSmsProvider não pode ser usado em produção. Configure SMS_PROVIDER.");
    }
    await mkdir(dirname(this.caminho), { recursive: true });
    await writeFile(this.caminho, JSON.stringify({ to: toE164, text }), "utf8");
  }
}
