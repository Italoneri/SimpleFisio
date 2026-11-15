import { expect, test, type Page } from "@playwright/test";
import {
  entrarComoPaciente,
  esperarBotoesGrandes,
  esperarSemRolagemLateral,
  esperarSemViolacoesDeAcessibilidade,
  prepararBanco,
} from "./apoio";

const ANTONIA = "62 90000-0002";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

test.beforeEach(async () => {
  await prepararBanco({ comConsultas: true });
});

async function abrirLembretes(page: Page): Promise<void> {
  await entrarComoPaciente(page, ANTONIA);
  await page.getByRole("link", { name: "Lembretes no celular" }).click();
  await expect(page.getByRole("heading", { name: "Lembretes no celular" })).toBeVisible();
}

async function esperarTelaAcessivel(page: Page): Promise<void> {
  await esperarSemViolacoesDeAcessibilidade(page);
  await esperarBotoesGrandes(page);
  await esperarSemRolagemLateral(page);
}

test.describe("aplicativo instalável", () => {
  test("publica o manifest em português, abrindo no início", async ({ page, request }) => {
    await page.goto("/entrar");
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", /manifest\.webmanifest/);

    const manifest = (await (await request.get("/manifest.webmanifest")).json()) as Record<string, unknown>;
    expect(manifest).toMatchObject({ start_url: "/inicio", display: "standalone", lang: "pt-BR" });
  });

  test("serve os ícones e o service worker sem cache", async ({ request }) => {
    for (const caminho of ["/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-512.png"]) {
      const icone = await request.get(caminho);
      expect(icone.headers()["content-type"]).toBe("image/png");
    }

    const sw = await request.get("/sw.js");
    expect(sw.headers()["content-type"]).toContain("javascript");
    expect(sw.headers()["cache-control"]).toContain("no-cache");
  });
});

test.describe("tela de lembretes", () => {
  test("oferece o botão Ativar lembretes quando o celular ainda não respondeu", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Notification, "permission", { get: () => "default" });
    });

    await abrirLembretes(page);

    await expect(page.getByRole("button", { name: "Ativar lembretes" })).toBeVisible();
    await esperarTelaAcessivel(page);
  });

  test("explica como liberar quando os avisos estão bloqueados", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Notification, "permission", { get: () => "denied" });
    });

    await abrirLembretes(page);

    await expect(page.getByText("Os avisos estão bloqueados neste celular.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Ativar lembretes" })).toHaveCount(0);
    await esperarTelaAcessivel(page);
  });

  test("mostra que está ativado e guarda o aparelho para o paciente", async ({ page }) => {
    // O navegador de teste não fala com um serviço de push de verdade; a inscrição é simulada.
    await page.addInitScript(() => {
      const inscricao = {
        endpoint: "https://fcm.googleapis.com/fcm/send/aparelho-de-teste",
        toJSON: () => ({
          endpoint: "https://fcm.googleapis.com/fcm/send/aparelho-de-teste",
          keys: { p256dh: "chave-de-teste", auth: "segredo-de-teste" },
        }),
      };
      Object.defineProperty(Notification, "permission", { get: () => "default" });
      Notification.requestPermission = () => Promise.resolve("granted");
      PushManager.prototype.subscribe = () => Promise.resolve(inscricao as unknown as PushSubscription);
    });
    await abrirLembretes(page);
    const salvou = page.waitForResponse((resposta) => resposta.url().endsWith("/api/push/inscricao"));

    await page.getByRole("button", { name: "Ativar lembretes" }).click();

    expect((await salvou).status()).toBe(200);
    await expect(page.getByText("Lembretes ativados neste celular.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Ativar lembretes" })).toHaveCount(0);
    await esperarTelaAcessivel(page);
  });

  test.describe("no iPhone, fora da tela de início", () => {
    test.use({ userAgent: IPHONE });

    test("ensina a colocar o aplicativo na tela de início", async ({ page }) => {
      await page.addInitScript(() => {
        Reflect.deleteProperty(window, "PushManager");
      });

      await abrirLembretes(page);

      await expect(
        page.getByText(
          "No iPhone, primeiro coloque o aplicativo na tela de início: toque em Compartilhar e depois em Adicionar à Tela de Início.",
        ),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Ativar lembretes" })).toHaveCount(0);
      await esperarTelaAcessivel(page);
    });
  });
});

test.describe("sem internet", () => {
  test("mostra uma tela simples e volta ao normal ao tentar de novo", async ({ page, context }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);

    await context.setOffline(true);
    await page.goto("/historico");

    await expect(page.getByRole("heading", { name: "Sem internet" })).toBeVisible();
    await esperarSemViolacoesDeAcessibilidade(page);

    await context.setOffline(false);
    await page.getByRole("link", { name: "Tentar de novo" }).click();

    await expect(page.getByRole("heading", { name: "Histórico" })).toBeVisible();
  });
});
