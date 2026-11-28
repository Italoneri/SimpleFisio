import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resetDb } from "@/test/db";
import { cabeNoLimite, cabeNoLimitePorIp, consumeRateLimit, ipDoCliente } from "./limites";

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

describe("cabeNoLimite", () => {
  beforeEach(resetDb);

  it("só conta, sem registrar a tentativa", async () => {
    for (let i = 0; i < 10; i += 1) expect(await cabeNoLimite("chave", REGRA, AGORA)).toBe(true);

    expect(await db.rateLimitEvent.count()).toBe(0);
  });

  it("diz que não cabe quando as tentativas registradas chegam ao máximo", async () => {
    for (let i = 0; i < 3; i += 1) await consumeRateLimit("chave", REGRA, AGORA);

    expect(await cabeNoLimite("chave", REGRA, AGORA)).toBe(false);
    expect(await cabeNoLimite("chave", REGRA, new Date(AGORA.getTime() + REGRA.windowMs))).toBe(true);
  });

  it("pula o limite por IP quando o IP é desconhecido", async () => {
    for (let i = 0; i < 3; i += 1) await consumeRateLimit("ip:null", REGRA, AGORA);

    expect(await cabeNoLimitePorIp("ip", null, REGRA, AGORA)).toBe(true);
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
    expect(ipDoCliente("9.9.9.9", 0)).toBeNull();
  });

  it.each([null, "", " , "])("devolve nulo, e não um valor compartilhado, quando o cabeçalho é %j", (xff) => {
    expect(ipDoCliente(xff, 1)).toBeNull();
  });

  it("devolve nulo quando há menos saltos do que proxies configurados", () => {
    expect(ipDoCliente("203.0.113.7", 2)).toBeNull();
  });
});
