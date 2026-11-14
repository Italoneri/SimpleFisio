import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FileSmsProvider } from "./arquivo";

describe("FileSmsProvider", () => {
  it("grava a última mensagem no arquivo, para os testes de ponta a ponta lerem o código", async () => {
    const caminho = join(mkdtempSync(join(tmpdir(), "sf-sms-")), "sms.json");
    const provider = new FileSmsProvider("test", caminho);

    await provider.send("+5562900000001", "primeira");
    await provider.send("+5562900000001", "seu código é 123456");

    expect(JSON.parse(readFileSync(caminho, "utf8"))).toEqual({
      to: "+5562900000001",
      text: "seu código é 123456",
    });
  });

  it("recusa enviar em produção", async () => {
    const provider = new FileSmsProvider("production", "qualquer.json");

    await expect(provider.send("+5562900000001", "texto")).rejects.toThrow(/produção/);
  });
});
