import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import {
  entrarComoEquipe,
  entrarComoPaciente,
  esperarSemRolagemLateral,
  esperarSemViolacoesDeAcessibilidade,
  prepararBanco,
  type Cenario,
} from "./apoio";

let cenario: Cenario;

test.beforeEach(async () => {
  cenario = await prepararBanco({ comConsultas: true });
});

async function abrirPaciente(page: Page): Promise<void> {
  await entrarComoEquipe(page, "admin@teste.local");
  await page.goto(`/admin/pacientes/${cenario.antoniaId}`);
  await expect(page.getByRole("heading", { name: "Antônia Pereira" })).toBeVisible();
}

async function esperarTelaAcessivel(page: Page): Promise<void> {
  await esperarSemViolacoesDeAcessibilidade(page);
  await esperarSemRolagemLateral(page);
}

test.describe("LGPD no painel do admin", () => {
  test("exporta os dados do paciente em JSON", async ({ page }) => {
    await abrirPaciente(page);
    await esperarTelaAcessivel(page);

    const baixando = page.waitForEvent("download");
    await page.getByRole("link", { name: "Exportar dados (JSON)" }).click();
    const arquivo = await baixando;

    expect(arquivo.suggestedFilename()).toMatch(/^paciente-.+\.json$/);
    const dados = JSON.parse(await readFile(await arquivo.path(), "utf8")) as {
      paciente: { nome: string; telefone: string };
      consultas: unknown[];
    };
    expect(dados.paciente).toMatchObject({ nome: "Antônia Pereira", telefone: "+5562900000002" });
    expect(dados.consultas.length).toBeGreaterThan(0);
  });

  test("encerra as sessões depois de confirmar, e o paciente precisa entrar de novo", async ({ page, browser }) => {
    const celular = await browser.newContext();
    const telaDoPaciente = await celular.newPage();
    await entrarComoPaciente(telaDoPaciente, "62 90000-0002");

    await abrirPaciente(page);
    await page.getByRole("link", { name: "Encerrar sessões" }).click();
    await expect(page.getByRole("heading", { name: "Encerrar as sessões de Antônia Pereira?" })).toBeVisible();
    await esperarTelaAcessivel(page);
    await page.getByRole("button", { name: "Encerrar sessões" }).click();

    await expect(page.getByRole("status")).toContainText("1 sessão encerrada");
    await telaDoPaciente.goto("/inicio");
    await expect(telaDoPaciente).toHaveURL(/\/entrar$/);
    await celular.close();
  });

  test("anonimiza depois de confirmar e tira o paciente da lista", async ({ page }) => {
    await abrirPaciente(page);
    await page.getByRole("link", { name: "Anonimizar" }).click();
    await expect(page.getByRole("heading", { name: "Anonimizar Antônia Pereira?" })).toBeVisible();
    await page.getByRole("button", { name: "Anonimizar paciente" }).click();

    await expect(page.getByRole("heading", { name: "Paciente anonimizado" })).toBeVisible();
    await page.goto("/admin/pacientes");
    await expect(page.getByRole("row").filter({ hasText: "Antônia" })).toHaveCount(0);
  });

  test("desistir da confirmação não muda nada", async ({ page }) => {
    await abrirPaciente(page);
    await page.getByRole("link", { name: "Excluir de vez" }).click();
    await page.getByRole("link", { name: "Não fazer isso e voltar" }).click();

    await expect(page.getByRole("heading", { name: "Antônia Pereira" })).toBeVisible();
  });

  test("exclui de vez depois de confirmar e registra na auditoria", async ({ page }) => {
    await abrirPaciente(page);
    await page.getByRole("link", { name: "Excluir de vez" }).click();
    await expect(page.getByRole("heading", { name: "Excluir Antônia Pereira de vez?" })).toBeVisible();
    await page.getByRole("button", { name: "Excluir paciente de vez" }).click();

    await page.waitForURL(/\/admin\/pacientes$/);
    await expect(page.getByRole("row").filter({ hasText: "Antônia" })).toHaveCount(0);

    await page.getByRole("link", { name: "Auditoria" }).click();
    const linha = page.getByRole("row").filter({ hasText: "Excluiu paciente" });
    await expect(linha).toContainText("Recepção");
    await expect(page.getByRole("table")).not.toContainText("Antônia");
    await expect(page.getByRole("table")).not.toContainText("90000");
    await esperarTelaAcessivel(page);
  });

  test("profissional não abre a auditoria nem as ferramentas de LGPD", async ({ page }) => {
    await entrarComoEquipe(page, "ana@teste.local");

    for (const rota of [
      "/admin/auditoria",
      `/admin/pacientes/${cenario.antoniaId}/privacidade/excluir`,
      `/admin/pacientes/${cenario.antoniaId}/exportar`,
    ]) {
      await page.goto(rota);
      await expect(page).toHaveURL(/\/profissional\/agenda/);
    }
  });
});
