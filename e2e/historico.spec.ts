import { expect, test, type Page } from "@playwright/test";
import {
  entrarComoPaciente,
  esperarBotoesGrandes,
  esperarSemRolagemLateral,
  esperarSemViolacoesDeAcessibilidade,
  prepararBanco,
  type Cenario,
} from "./apoio";

let cenario: Cenario;

test.beforeEach(async () => {
  cenario = await prepararBanco({ comConsultas: true, comAvaliacao: true });
});

const ANTONIA = "62 90000-0002";
const ANA = "62 90000-0031";

async function esperarTelaAcessivel(page: Page): Promise<void> {
  await esperarSemViolacoesDeAcessibilidade(page);
  await esperarBotoesGrandes(page);
  await esperarSemRolagemLateral(page);
}

async function avaliarComNotaRuim(page: Page): Promise<void> {
  await page.getByRole("link", { name: "Avaliar a consulta" }).click();
  await page.getByRole("button", { name: "2 estrelas: Ruim" }).click();
  await page.getByLabel("Atendimento").check();
  await page.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByRole("heading", { name: "Obrigado!" })).toBeVisible();
}

async function abrirMinhaAvaliacao(page: Page): Promise<void> {
  await page.goto("/historico");
  await page.getByRole("link", { name: "Ver minha avaliação" }).click();
  await expect(page.getByRole("heading", { name: "Sua avaliação" })).toBeVisible();
}

test.describe("avaliações no histórico", () => {
  test("mostraAvaliacaoNoHistorico", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await avaliarComNotaRuim(page);

    await page.getByRole("link", { name: "Ver histórico" }).click();
    await expect(page.getByText("Sua avaliação: 2 estrelas: Ruim")).toBeVisible();
    await esperarTelaAcessivel(page);

    await page.getByRole("link", { name: "Ver minha avaliação" }).click();
    await expect(page.getByRole("heading", { name: "Sua avaliação" })).toBeVisible();
    await expect(page.getByText("Atendimento")).toBeVisible();
    await esperarTelaAcessivel(page);
  });

  test("excluiAvaliacao", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await avaliarComNotaRuim(page);
    await abrirMinhaAvaliacao(page);

    await page.getByRole("link", { name: "Excluir avaliação" }).click();
    await expect(page.getByRole("heading", { name: "Excluir sua avaliação?" })).toBeVisible();
    await esperarTelaAcessivel(page);
    await page.getByRole("button", { name: "Sim, excluir" }).click();

    await expect(page.getByRole("heading", { name: "Avaliação excluída." })).toBeVisible();
    await esperarTelaAcessivel(page);
    await page.getByRole("link", { name: "Voltar para o histórico" }).click();
    await expect(page.getByRole("link", { name: "Avaliar esta consulta" })).toBeVisible();
  });

  test("enviaDeNovo", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await avaliarComNotaRuim(page);
    await abrirMinhaAvaliacao(page);

    await page.getByRole("link", { name: "Enviar de novo" }).click();
    await page.getByRole("button", { name: "5 estrelas: Muito boa" }).click();
    await expect(page.getByRole("heading", { name: "Que bom que você gostou!" })).toBeVisible();
    await page.getByRole("link", { name: "Não, obrigado" }).click();
    await page.getByRole("link", { name: "Ver histórico" }).click();

    await expect(page.getByText("Sua avaliação: 5 estrelas: Muito boa")).toBeVisible();
  });

  test("refazerSemNotaMostraADispensa", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await avaliarComNotaRuim(page);
    await abrirMinhaAvaliacao(page);

    await page.getByRole("link", { name: "Enviar de novo" }).click();
    await page.getByRole("button", { name: "Não quero avaliar" }).click();
    await expect(page.getByRole("heading", { name: "Sua avaliação" })).toBeVisible();
    await expect(page.getByText("Você preferiu não avaliar.")).toBeVisible();
  });

  test("responsavelNaoVeAvaliacaoDoPaciente", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await avaliarComNotaRuim(page);

    await page.context().clearCookies();
    await entrarComoPaciente(page, ANA);
    await page.goto("/historico");
    await expect(page.getByText(/Sua avaliação:/)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Avaliar esta consulta" })).toBeVisible();
  });

  test("excluirFuncionaSemJavaScript", async ({ page, browser, baseURL }) => {
    await entrarComoPaciente(page, ANTONIA);
    await avaliarComNotaRuim(page);
    const contexto = await browser.newContext({
      baseURL,
      javaScriptEnabled: false,
      storageState: await page.context().storageState(),
    });
    try {
      const semJs = await contexto.newPage();
      await semJs.goto(`/historico/${cenario.avaliacaoDaAntonia}/excluir`);
      await semJs.getByRole("button", { name: "Sim, excluir" }).click();
      await expect(semJs.getByRole("heading", { name: "Avaliação excluída." })).toBeVisible();
    } finally {
      await contexto.close();
    }
  });

  test("rotaDeOutraConsultaVoltaAoHistorico", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    for (const rota of ["/historico/id-que-nao-existe", "/historico/id-que-nao-existe/excluir"]) {
      await page.goto(rota);
      await page.waitForURL("**/historico");
    }
  });
});
