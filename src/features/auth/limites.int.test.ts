import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resetDb } from "@/test/db";
import { consumeRateLimit, ipDoCliente } from "./limites";

const AGORA = new Date("2026-11-20T15:00:00Z");
const REGRA = { max: 3, windowMs: 60_000 };

describe("consumeRateLimit", () => {
  beforeEach(resetDb);

  it("libera exatamente o máximo mesmo com tentativas simultâneas", async () => {
    // Abre várias conexões antes, para as tentativas realmente rodarem ao mesmo tempo.
    await Promise.all(Array.from({ length: 8 }, () => db.$queryRaw`SELECT pg_sleep(0.05)::text`));

    const respostas = await Promise.all(
      Array.from({ length: 12 }, () => consumeRateLimit("chave", REGRA, AGORA)),
    );

    expect(respostas.filter(Boolean)).toHaveLength(3);
  });

  it("conta cada chave separadamente", async () => {
    for (let i = 0; i < 3; i += 1) await consumeRateLimit("a", REGRA, AGORA);

    expect(await consumeRateLimit("a", REGRA, AGORA)).toBe(false);
    expect(await consumeRateLimit("b", REGRA, AGORA)).toBe(true);
  });
});

describe("ipDoCliente", () => {
  it.each([
    // [X-Forwarded-For, proxies confiáveis, esperado]
    ["203.0.113.7", 1, "203.0.113.7"],
    ["1.1.1.1, 203.0.113.7", 1, "203.0.113.7"],
    ["1.1.1.1, 203.0.113.7, 10.0.0.2", 2, "203.0.113.7"],
    [" 1.1.1.1 ,203.0.113.7 ", 1, "203.0.113.7"],
  ])("com %j e %i proxy confiável devolve %s", (xff, proxies, esperado) => {
    expect(ipDoCliente(xff, proxies)).toBe(esperado);
  });

  it("ignora o valor forjado pelo cliente à esquerda", () => {
    expect(ipDoCliente("9.9.9.9, 203.0.113.7", 1)).not.toBe("9.9.9.9");
  });

  it("não confia no cabeçalho quando não há proxy configurado", () => {
    expect(ipDoCliente("9.9.9.9", 0)).toBe("sem-proxy");
  });

  it.each([null, "", " , "])("devolve um valor fixo quando o cabeçalho é %j", (xff) => {
    expect(ipDoCliente(xff, 1)).toBe("desconhecido");
  });

  it("devolve um valor fixo quando há menos saltos do que proxies configurados", () => {
    expect(ipDoCliente("203.0.113.7", 2)).toBe("desconhecido");
  });
});
