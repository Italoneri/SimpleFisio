import { beforeEach, describe, expect, it } from "vitest";
import { env } from "@/lib/env";
import { criarConfiguracoes, resetDb } from "@/test/db";
import { GET, POST } from "./route";

const URL_DO_CRON = "http://localhost/api/cron/lembretes";

const pedido = (authorization?: string, method = "GET"): Request =>
  new Request(URL_DO_CRON, { method, headers: authorization ? { authorization } : {} });

describe("rota de cron dos lembretes", () => {
  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
  });

  it.each([
    ["sem cabeçalho", undefined],
    ["com segredo errado", "Bearer errado"],
    ["com o segredo sem o prefixo Bearer", env.CRON_SECRET],
    ["com segredo de mesmo tamanho, mas diferente", `Bearer ${"x".repeat(env.CRON_SECRET.length)}`],
  ])("responde 401 %s", async (_caso, authorization) => {
    const resposta = await GET(pedido(authorization));

    expect(resposta.status).toBe(401);
    expect(await resposta.json()).toEqual({ erro: "não autorizado" });
  });

  it("roda o job e devolve o resumo com o segredo certo", async () => {
    const resposta = await GET(pedido(`Bearer ${env.CRON_SECRET}`));

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ enviados: 0, semDestino: 0, falhas: 0, ignorados: 0, comentariosApagados: 0 });
  });

  it("aceita POST, para agendadores que não fazem GET", async () => {
    const resposta = await POST(pedido(`Bearer ${env.CRON_SECRET}`, "POST"));

    expect(resposta.status).toBe(200);
  });

  it("não guarda a resposta em cache", async () => {
    const resposta = await GET(pedido(`Bearer ${env.CRON_SECRET}`));

    expect(resposta.headers.get("cache-control")).toBe("no-store");
  });
});
