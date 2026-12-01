import { expect, test, type Page } from "@playwright/test";
import {
  entrarComoEquipe,
  entrarComoPaciente,
  esperarBotoesGrandes,
  esperarSemRolagemLateral,
  esperarSemViolacoesDeAcessibilidade,
  esperarTabelasSemRolagem,
  prepararBanco,
  type Cenario,
} from "./apoio";

let cenario: Cenario;

test.beforeEach(async () => {
  cenario = await prepararBanco({ comConsultas: true, comAvaliacao: true });
});

const ANTONIA = "62 90000-0002";
const ANA = "62 90000-0031";
const TITULO_DO_CARTAO = "Como foi sua consulta?";

async function esperarTelaAcessivel(page: Page): Promise<void> {
  await esperarSemViolacoesDeAcessibilidade(page);
  await esperarBotoesGrandes(page);
  await esperarSemRolagemLateral(page);
}

test.describe("avaliação da consulta", () => {
  test("pacienteAvaliaEContaMais", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);

    const proxima = page.getByRole("region", { name: "Sua próxima consulta" });
    const cartao = page.getByRole("region", { name: TITULO_DO_CARTAO });
    await expect(cartao).toBeVisible();
    const regioes = await page.locator("main section[aria-labelledby]").evaluateAll((secoes) =>
      secoes.map((s) => s.getAttribute("aria-labelledby")),
    );
    expect(regioes.indexOf("proxima")).toBeGreaterThanOrEqual(0);
    expect(regioes.indexOf("avaliacao")).toBeGreaterThan(regioes.indexOf("proxima"));
    await expect(proxima).toBeVisible();
    await esperarTelaAcessivel(page);

    await cartao.getByRole("link", { name: "Avaliar a consulta" }).click();
    await expect(page.getByRole("heading", { name: TITULO_DO_CARTAO })).toBeVisible();
    await expect(page.locator("main form").getByRole("button")).toHaveText([
      /5 estrelas: Muito boa/,
      /4 estrelas: Boa/,
      /3 estrelas: Mais ou menos/,
      /2 estrelas: Ruim/,
      /1 estrela: Muito ruim/,
      /Não quero avaliar/,
    ]);
    await esperarTelaAcessivel(page);

    await page.getByRole("button", { name: "2 estrelas: Ruim" }).click();
    await expect(page.getByRole("heading", { name: "Sentimos muito pelo que aconteceu." })).toBeVisible();
    await esperarTelaAcessivel(page);

    await page.getByLabel("Horário e espera").check();
    await page.getByLabel("Quer escrever alguma coisa?").fill("Demorou um pouco para chamar.");
    await page.getByLabel("Quero que a clínica me ligue sobre isso").check();
    await page.getByRole("button", { name: "Enviar" }).click();

    await expect(page.getByRole("heading", { name: "Obrigado!" })).toBeVisible();
    await expect(page.getByText("A recepção vai ligar para você.")).toBeVisible();
    await esperarTelaAcessivel(page);

    await page.getByRole("link", { name: "Voltar para o início" }).click();
    await page.waitForURL("**/inicio");
    await expect(page.getByRole("region", { name: TITULO_DO_CARTAO })).toHaveCount(0);
  });

  test("responsavelAvaliaSeparado", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.getByRole("link", { name: "Avaliar a consulta" }).click();
    await page.getByRole("button", { name: "5 estrelas: Muito boa" }).click();
    await page.getByRole("link", { name: "Não, obrigado" }).click();
    await expect(page.getByRole("heading", { name: "Obrigado!" })).toBeVisible();

    await page.context().clearCookies();
    await entrarComoPaciente(page, ANA);

    await expect(page.getByRole("region", { name: "Como foi a consulta de Antônia?" })).toBeVisible();
    await page.getByRole("link", { name: "Avaliar a consulta" }).click();
    await page.getByRole("button", { name: "3 estrelas: Mais ou menos" }).click();
    await expect(page.getByRole("heading", { name: "Sentimos muito pelo que aconteceu." })).toBeVisible();
    await expect(page.getByText("Não escreva informações sobre a saúde de Antônia.")).toBeVisible();
    await esperarTelaAcessivel(page);

    await page.getByRole("link", { name: "Não, obrigado" }).click();
    await expect(page.getByRole("heading", { name: "Obrigado!" })).toBeVisible();
    await expect(page.getByText("A recepção vai ligar")).toHaveCount(0);
  });

  test("notaBaixaPedeDesculpas", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.getByRole("link", { name: "Avaliar a consulta" }).click();
    await page.getByRole("button", { name: "2 estrelas: Ruim" }).click();

    await expect(page.getByRole("heading", { name: "Sentimos muito pelo que aconteceu." })).toBeVisible();
    await expect(page.getByRole("group", { name: "O que podemos melhorar?" })).toBeVisible();
    await expect(page.getByLabel("Quero que a clínica me ligue sobre isso")).toBeVisible();
    await esperarTelaAcessivel(page);
  });

  test("notaAltaAgradece", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.getByRole("link", { name: "Avaliar a consulta" }).click();
    await page.getByRole("button", { name: "5 estrelas: Muito boa" }).click();

    await expect(page.getByRole("heading", { name: "Que bom que você gostou!" })).toBeVisible();
    await expect(page.getByRole("group", { name: "O que foi bom?" })).toBeVisible();
    await expect(page.getByLabel("Quero que a clínica me ligue sobre isso")).toHaveCount(0);
    await esperarTelaAcessivel(page);

    await page.getByRole("link", { name: "Não, obrigado" }).click();
    await expect(page.getByRole("heading", { name: "Obrigado!" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ver histórico" })).toBeVisible();
  });

  test("naoQueroAvaliarTiraOCartao", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.getByRole("link", { name: "Avaliar a consulta" }).click();
    await page.getByRole("button", { name: "Não quero avaliar" }).click();

    await page.waitForURL("**/inicio?avaliacao=dispensada");
    await expect(page.getByRole("status").filter({ hasText: "Tudo bem. Não vamos perguntar sobre esta consulta." })).toBeVisible();
    await expect(page.getByRole("region", { name: TITULO_DO_CARTAO })).toHaveCount(0);
    await esperarTelaAcessivel(page);
  });

  test("notaEDetalhesFuncionamSemJavaScript", async ({ page, browser, baseURL }) => {
    await entrarComoPaciente(page, ANTONIA);
    const contexto = await browser.newContext({
      baseURL,
      javaScriptEnabled: false,
      storageState: await page.context().storageState(),
    });
    try {
      const semJs = await contexto.newPage();
      await semJs.goto(`/inicio/avaliar/${cenario.avaliacaoDaAntonia}`);
      await semJs.getByRole("button", { name: "2 estrelas: Ruim" }).click();
      await expect(semJs.getByRole("heading", { name: "Sentimos muito pelo que aconteceu." })).toBeVisible();

      await semJs.getByLabel("Horário e espera").check();
      await semJs.getByLabel("Quer escrever alguma coisa?").fill("Esperei bastante.");
      await semJs.getByLabel("Quero que a clínica me ligue sobre isso").check();
      await semJs.getByRole("button", { name: "Enviar" }).click();

      await expect(semJs.getByRole("heading", { name: "Obrigado!" })).toBeVisible();
      await expect(semJs.getByText("A recepção vai ligar para você.")).toBeVisible();
    } finally {
      await contexto.close();
    }
  });

  test("rotaDeOutraConsultaVoltaAoInicio", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.goto("/inicio/avaliar/id-que-nao-existe");
    await page.waitForURL("**/inicio");
  });

  test("recepcaoVePedidoDeContatoELiga", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.getByRole("link", { name: "Avaliar a consulta" }).click();
    await page.getByRole("button", { name: "2 estrelas: Ruim" }).click();
    await page.getByLabel("Horário e espera").check();
    await page.getByLabel("Quer escrever alguma coisa?").fill("Demorou um pouco para chamar.");
    await page.getByLabel("Quero que a clínica me ligue sobre isso").check();
    await page.getByRole("button", { name: "Enviar" }).click();
    await expect(page.getByRole("heading", { name: "Obrigado!" })).toBeVisible();

    await page.context().clearCookies();
    await entrarComoEquipe(page, "admin@teste.local");
    await page.getByRole("link", { name: "Avaliações", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Avaliações das consultas" })).toBeVisible();

    const contato = page.getByRole("region", { name: /Pediram contato/ });
    await expect(contato.getByText("Antônia Pereira")).toBeVisible();
    await expect(contato.getByText("(62) 90000-0002")).toBeVisible();
    await expect(contato.getByText("Demorou um pouco para chamar.")).toBeVisible();
    await esperarSemViolacoesDeAcessibilidade(page);
    await esperarSemRolagemLateral(page);
    await esperarTabelasSemRolagem(page);

    await contato.getByRole("button", { name: "Já liguei" }).click();
    await expect(page.getByText("Ninguém está esperando ligação.")).toBeVisible();

    const respostas = page.getByRole("region", { name: /Respostas/ });
    await expect(respostas.getByText(/Ligou em/)).toBeVisible();
    await expect(respostas).not.toContainText("Antônia");
    await esperarSemViolacoesDeAcessibilidade(page);
    await esperarSemRolagemLateral(page);
    await esperarTabelasSemRolagem(page);
  });

  test("respostasRecolhemComentarioLongoEAssuntos", async ({ page }) => {
    const longo = "A recepção demorou bastante para chamar e ninguém avisou do atraso. ".repeat(2);
    await entrarComoPaciente(page, ANTONIA);
    await page.getByRole("link", { name: "Avaliar a consulta" }).click();
    await page.getByRole("button", { name: "2 estrelas: Ruim" }).click();
    await page.getByLabel("Horário e espera").check();
    await page.getByLabel("Recepção").check();
    await page.getByLabel("Quer escrever alguma coisa?").fill(longo);
    await page.getByRole("button", { name: "Enviar" }).click();
    await expect(page.getByRole("heading", { name: "Obrigado!" })).toBeVisible();

    await page.context().clearCookies();
    await entrarComoEquipe(page, "admin@teste.local");
    await page.getByRole("link", { name: "Avaliações", exact: true }).click();

    const resumo = page.getByRole("region", { name: "Resumo do período" });
    await expect(resumo.getByRole("heading", { name: "O que pode melhorar (notas 1 a 3)" })).toBeVisible();

    const respostas = page.getByRole("region", { name: /Respostas/ });
    await expect(respostas.getByText(longo.trim())).toBeHidden();
    await respostas.getByText("Ver comentário").click();
    await expect(respostas.getByText(longo.trim())).toBeVisible();
    await respostas.getByText("Ver 2 assuntos").click();
    await expect(respostas.getByText("Recepção", { exact: true })).toBeVisible();
    await esperarSemViolacoesDeAcessibilidade(page);
    await esperarSemRolagemLateral(page);
  });

  test("baixaPlanilhaSemTelefone", async ({ page }) => {
    await entrarComoPaciente(page, ANTONIA);
    await page.getByRole("link", { name: "Avaliar a consulta" }).click();
    await page.getByRole("button", { name: "2 estrelas: Ruim" }).click();
    await page.getByLabel("Quero que a clínica me ligue sobre isso").check();
    await page.getByRole("button", { name: "Enviar" }).click();
    await expect(page.getByRole("heading", { name: "Obrigado!" })).toBeVisible();

    await page.context().clearCookies();
    await entrarComoEquipe(page, "admin@teste.local");
    await page.getByRole("link", { name: "Avaliações", exact: true }).click();

    const download = page.waitForEvent("download");
    await page.getByRole("link", { name: "Baixar planilha (CSV)" }).click();
    const arquivo = await (await download).createReadStream();
    const pedacos: Buffer[] = [];
    for await (const pedaco of arquivo) pedacos.push(Buffer.from(pedaco));
    const csv = Buffer.concat(pedacos).toString("utf8");

    expect(csv.startsWith("\uFEFF\"data_da_consulta\";\"hora\"")).toBe(true);
    expect(csv).not.toContain("90000");
    expect(csv).not.toContain("Antônia");
  });
});
