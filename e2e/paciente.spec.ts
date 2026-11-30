import { expect, test, type Page } from "@playwright/test";
import { formatDataPorExtenso } from "../src/lib/datas";
import {
  entrarComoEquipe,
  entrarComoPaciente,
  esperarBotoesGrandes,
  esperarSemRolagemLateral,
  esperarSemViolacoesDeAcessibilidade,
  prepararBanco,
  type Cenario,
} from "./apoio";

let cenario: Cenario;

test.beforeEach(async () => {
  cenario = await prepararBanco({ comConsultas: true });
});

const ANTONIA = "62 90000-0002";
const CASAL = "62 90000-0001";

function proximaPorExtenso(): string {
  if (!cenario.proximaDaAntonia) throw new Error("cenário sem consultas");
  return formatDataPorExtenso(new Date(cenario.proximaDaAntonia));
}

async function esperarTelaAcessivel(page: Page): Promise<void> {
  await esperarSemViolacoesDeAcessibilidade(page);
  await esperarBotoesGrandes(page);
  await esperarSemRolagemLateral(page);
}

test.describe("início do paciente", () => {
  test("mostra a próxima consulta por extenso e manda ir à recepção", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);

    await expect(page.getByRole("heading", { name: "Olá, Antônia" })).toBeVisible();
    const cartao = page.getByRole("region", { name: "Sua próxima consulta" });
    await expect(cartao).toContainText(proximaPorExtenso());
    await expect(cartao).toContainText("Venha à recepção da Fisioterapia.");
    await expect(cartao).not.toContainText("fisioterapeuta Ana");
    await expect(page.getByText("A clínica nunca pede dinheiro, Pix ou senhas por mensagem.")).toBeVisible();
    await esperarTelaAcessivel(page);
  });

  test("tem a navegação fixa com os quatro itens, sempre com texto", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);

    const itens = page.getByRole("navigation", { name: "Menu principal" }).getByRole("link");
    await expect(itens).toHaveText(["Início", "Minhas consultas", "Histórico", "Falar com a clínica"]);
    await expect(itens.first()).toHaveAttribute("aria-current", "page");

    const alturas = await itens.evaluateAll((links) => links.map((l) => Math.round(l.getBoundingClientRect().height)));
    expect(alturas.filter((altura) => altura < 56)).toEqual([]);

    // O menu fixo não pode esconder o cartão: a consulta inteira aparece sem rolar a tela.
    const cartao = await page.getByRole("region", { name: "Sua próxima consulta" }).boundingBox();
    const menu = await page.getByRole("navigation", { name: "Menu principal" }).boundingBox();
    expect((cartao?.y ?? 0) + (cartao?.height ?? 0)).toBeLessThanOrEqual(menu?.y ?? 0);
  });

  test("“Vou comparecer” confirma e a clínica vê no painel", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.getByRole("button", { name: "Vou comparecer" }).click();

    await expect(page.getByRole("status")).toContainText("Você avisou que vai comparecer");

    await page.getByRole("link", { name: "Sair" }).click();
    await page.getByRole("button", { name: "Sim, sair" }).click();
    await expect(page.getByRole("heading", { name: "Entrar" })).toBeVisible();
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/agenda?dia=${cenario.proximaDaAntonia?.slice(0, 10)}`);

    const linha = page.getByRole("row").filter({ hasText: "Antônia Pereira" });
    await expect(linha).toContainText("Confirmada");
    await expect(linha).toContainText("Vai comparecer");
  });

  test("painel aberto mostra a confirmação sem apertar F5", async ({ page, browser }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/agenda?dia=${cenario.proximaDaAntonia?.slice(0, 10)}`);
    const linha = page.getByRole("row").filter({ hasText: "Antônia Pereira" });
    await expect(linha).not.toContainText("Vai comparecer");

    const contexto = await browser.newContext();
    try {
      const celular = await contexto.newPage();
      await entrarComoPaciente(celular, ANTONIA);
      await celular.getByRole("button", { name: "Vou comparecer" }).click();
      await expect(celular.getByRole("status")).toContainText("Você avisou que vai comparecer");
    } finally {
      await contexto.close();
    }

    // Voltar para a aba atualiza na hora; parada na tela, ela se atualiza a cada 30 segundos.
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(linha).toContainText("Vai comparecer");
  });

  test("“Não vou poder ir” pede confirmação, não cancela e manda ligar para remarcar", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.getByRole("link", { name: "Não vou poder ir" }).click();

    await expect(page.getByRole("heading", { name: "Avisar que você não vai poder ir?" })).toBeVisible();
    await esperarTelaAcessivel(page);
    await page.getByRole("button", { name: "Sim, não vou poder ir" }).click();

    await expect(page.getByRole("heading", { name: "Avisamos a clínica" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ligar para a clínica" })).toHaveAttribute(
      "href",
      "tel:+5562900000099",
    );
    await esperarTelaAcessivel(page);

    await page.getByRole("link", { name: "Início" }).click();
    await expect(page.getByRole("status")).toContainText("Você avisou que não vai poder ir");
    await expect(page.getByRole("region", { name: "Sua próxima consulta" })).toContainText(proximaPorExtenso());
  });

  test("avisa quando não há consulta marcada", async ({ page }) => {
    await entrarComoPaciente(page, CASAL, "José");

    await expect(page.getByText("Você não tem consulta marcada.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Vou comparecer" })).toHaveCount(0);
  });

  test("deixa trocar de pessoa sem novo código quando o celular é compartilhado", async ({ page }) => {
    await entrarComoPaciente(page, CASAL, "José");
    await page.getByRole("link", { name: "Trocar de pessoa" }).click();
    await page.getByRole("button", { name: "Maria" }).click();

    await expect(page.getByRole("heading", { name: "Olá, Maria" })).toBeVisible();
  });

  test("não mostra “Trocar de pessoa” para quem usa o celular sozinho", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);

    await expect(page.getByRole("link", { name: "Trocar de pessoa" })).toHaveCount(0);
  });
});

test.describe("consultas e histórico", () => {
  test("lista as próximas consultas", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.getByRole("link", { name: "Minhas consultas" }).click();

    await expect(page.getByRole("heading", { name: "Minhas consultas" })).toBeVisible();
    await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(2);
    await esperarTelaAcessivel(page);
  });

  test("mostra no histórico data e situação, só do próprio paciente", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.getByRole("link", { name: "Histórico" }).click();

    const itens = page.getByRole("main").getByRole("listitem");
    await expect(itens).toHaveCount(3);
    await expect(itens.nth(0)).toContainText("Realizada");
    await expect(itens.nth(1)).toContainText("Faltou");
    await expect(itens.nth(2)).toContainText("Cancelada");
    await expect(itens.nth(0)).toContainText("às 14h");
    await esperarTelaAcessivel(page);
  });
});

test.describe("falar com a clínica e confiança", () => {
  test("oferece ligar e WhatsApp com os números oficiais", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.getByRole("link", { name: "Falar com a clínica" }).click();

    await expect(page.getByRole("link", { name: "Ligar para a clínica" })).toHaveAttribute(
      "href",
      "tel:+5562900000099",
    );
    await expect(page.getByRole("link", { name: "Falar no WhatsApp" })).toHaveAttribute(
      "href",
      `https://wa.me/5562900000099?text=${encodeURIComponent("Olá, sou paciente da clínica.")}`,
    );
    await esperarTelaAcessivel(page);
  });

  test("explica como saber se é mesmo a clínica, com os números em destaque", async ({ page }) => {
    await page.goto("/e-a-clinica");

    await expect(page.getByRole("heading", { name: "Como saber se é mesmo a clínica?" })).toBeVisible();
    await expect(page.getByText("(62) 90000-0099").first()).toBeVisible();
    await esperarTelaAcessivel(page);
  });

  test("página de privacidade é pública e em linguagem simples", async ({ page }) => {
    await page.goto("/privacidade");

    await expect(page.getByRole("heading", { name: "Privacidade" })).toBeVisible();
    await expect(page.getByText("do paciente: nome e celular")).toBeVisible();
    await expect(page.getByText("do responsável (opcional): nome e celular")).toBeVisible();
    await expect(page.getByText("as avaliações das consultas, se você quiser responder")).toBeVisible();
    await expect(page.getByText("o texto é apagado depois de 12 meses")).toBeVisible();
    await expect(page.getByText("Também não guardamos nada sobre sua saúde")).toHaveCount(0);
    await esperarTelaAcessivel(page);
  });

  test("“Aumentar letra” aumenta o texto e é lembrado ao trocar de tela", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    const tamanho = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    const antes = await tamanho();

    await page.getByRole("button", { name: "Aumentar letra" }).click();
    expect(await tamanho()).toBeGreaterThan(antes);

    await page.getByRole("link", { name: "Histórico" }).click();
    await expect(page.getByRole("heading", { name: "Histórico" })).toBeVisible();
    expect(await tamanho()).toBeGreaterThan(antes);
    await esperarSemRolagemLateral(page);
  });
});

test.describe("acessibilidade de todas as telas do paciente", () => {
  const TELAS = [
    "/inicio",
    "/inicio/nao-vou",
    "/inicio/sair",
    "/consultas",
    "/historico",
    "/falar",
    "/notificacoes",
    "/entrar/quem",
    "/e-a-clinica",
    "/privacidade",
  ];

  test("passam no axe (AA), têm botões de pelo menos 56 px e cabem em 360 px", async ({ page }) => {
    await entrarComoPaciente(page, CASAL, "Maria");

    for (const tela of TELAS) {
      await page.goto(tela);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await esperarTelaAcessivel(page);
    }
  });
});
