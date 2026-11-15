import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// O service worker é um arquivo solto (public/sw.js). Aqui ele roda com um `self` de mentira,
// para conferir o que faz em cada evento sem precisar de navegador.

const CODIGO = readFileSync("public/sw.js", "utf8");

type Ouvinte = (evento: Record<string, unknown>) => void;
type Janela = { url: string; focus: () => Promise<void> };

function carregar(opcoes: { janelas?: Janela[]; fetch?: () => Promise<Response> } = {}) {
  const ouvintes = new Map<string, Ouvinte>();
  const notificacoes: { title: string; options: { body?: string } }[] = [];
  const abertas: string[] = [];
  const self = {
    addEventListener: (tipo: string, ouvinte: Ouvinte) => ouvintes.set(tipo, ouvinte),
    skipWaiting: () => Promise.resolve(),
    registration: {
      showNotification: (title: string, options: { body?: string }) => {
        notificacoes.push({ title, options });
        return Promise.resolve();
      },
    },
    clients: {
      claim: () => Promise.resolve(),
      matchAll: () => Promise.resolve(opcoes.janelas ?? []),
      openWindow: (url: string) => {
        abertas.push(url);
        return Promise.resolve();
      },
    },
  };
  const fetchFalso = opcoes.fetch ?? (() => Promise.reject(new TypeError("sem rede")));
  new Function("self", "fetch", CODIGO)(self, fetchFalso);

  async function disparar(tipo: string, evento: Record<string, unknown> = {}) {
    const esperas: Promise<unknown>[] = [];
    let resposta: Promise<Response> | undefined;
    const ouvinte = ouvintes.get(tipo);
    if (!ouvinte) throw new Error(`o service worker não escuta "${tipo}"`);
    ouvinte({
      ...evento,
      waitUntil: (promessa: Promise<unknown>) => esperas.push(promessa),
      respondWith: (promessa: Promise<Response>) => {
        resposta = promessa;
      },
    });
    await Promise.all(esperas);
    return resposta;
  }

  return { disparar, notificacoes, abertas };
}

const dadosDoPush = (texto: string) => ({ json: () => JSON.parse(texto) as unknown, text: () => texto });

describe("service worker", () => {
  it("mostra o lembrete recebido com título e texto", async () => {
    const sw = carregar();

    await sw.disparar("push", {
      data: dadosDoPush(JSON.stringify({ title: "Clínica Teste", body: "Maria, sua consulta é amanhã, às 14h." })),
    });

    expect(sw.notificacoes).toEqual([
      { title: "Clínica Teste", options: expect.objectContaining({ body: "Maria, sua consulta é amanhã, às 14h." }) },
    ]);
  });

  it.each([
    ["sem conteúdo", undefined],
    ["com conteúdo que não é JSON", dadosDoPush("texto solto")],
  ])("mostra um aviso genérico quando o push chega %s", async (_caso, data) => {
    const sw = carregar();

    await sw.disparar("push", { data });

    expect(sw.notificacoes).toHaveLength(1);
    expect(sw.notificacoes[0]?.title).not.toBe("");
    expect(sw.notificacoes[0]?.options.body).toContain("Abra o aplicativo");
  });

  it("abre o início ao tocar no lembrete quando o aplicativo está fechado", async () => {
    const sw = carregar();
    let fechou = false;

    await sw.disparar("notificationclick", { notification: { close: () => (fechou = true) } });

    expect(fechou).toBe(true);
    expect(sw.abertas).toEqual(["/inicio"]);
  });

  it("volta para a janela já aberta em vez de abrir outra", async () => {
    let focou = false;
    const janela = { url: "https://app.exemplo/historico", focus: async () => void (focou = true) };
    const sw = carregar({ janelas: [janela] });

    await sw.disparar("notificationclick", { notification: { close: () => undefined } });

    expect(focou).toBe(true);
    expect(sw.abertas).toEqual([]);
  });

  it("mostra a tela de sem internet quando abrir uma página falha", async () => {
    const sw = carregar();

    const resposta = await sw.disparar("fetch", { request: { mode: "navigate" } });

    expect(resposta?.status).toBe(503);
    expect(resposta?.headers.get("content-type")).toContain("text/html");
    const html = (await resposta?.text()) ?? "";
    expect(html).toContain("Sem internet");
    expect(html).toContain("Tentar de novo");
    expect(html).toContain('lang="pt-BR"');
  });

  it("entrega a página da rede quando há internet", async () => {
    const daRede = new Response("página");
    const sw = carregar({ fetch: () => Promise.resolve(daRede) });

    const resposta = await sw.disparar("fetch", { request: { mode: "navigate" } });

    expect(resposta).toBe(daRede);
  });

  it("não interfere em pedidos que não são de navegação", async () => {
    const sw = carregar();

    const resposta = await sw.disparar("fetch", { request: { mode: "cors" } });

    expect(resposta).toBeUndefined();
  });

  it("não guarda nada em cache, para nenhuma página de paciente ficar no aparelho", () => {
    expect(CODIGO).not.toMatch(/\bcaches\b/);
  });
});
