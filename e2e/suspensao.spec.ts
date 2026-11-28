import { expect, test, type Page } from "@playwright/test";
import {
  diaDaqui,
  entrarComoEquipe,
  entrarComoPaciente,
  esperarBotoesGrandes,
  esperarSemRolagemLateral,
  esperarSemViolacoesDeAcessibilidade,
  esperarTabelasSemRolagem,
  prepararBanco,
} from "./apoio";

const lista = (page: Page, titulo: string) => page.getByRole("region", { name: titulo, exact: true });

test.describe("suspender atendimento", () => {
  test("admin suspende pela tela, paciente vê o recado e o admin vê “Ciente”", async ({ page, browser }) => {
    await prepararBanco({ comConsultas: true });
    // A próxima consulta da Antônia é daqui a 2 dias, às 14h.
    const dia = diaDaqui(2);

    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/agenda?dia=${dia}`);
    await page.getByRole("link", { name: "Suspender atendimento" }).click();
    await expect(page.getByLabel("Dia")).toHaveValue(dia);
    await page.getByRole("button", { name: "Dia todo" }).click();
    await expect(page.getByLabel("Das")).toHaveValue("00:00");
    await expect(page.getByLabel("Às")).toHaveValue("23:59");
    await esperarSemViolacoesDeAcessibilidade(page);
    await page.getByRole("button", { name: "Ver o que será cancelado" }).click();

    await expect(page.getByRole("heading", { name: "Suspender o atendimento?" })).toBeVisible();
    await expect(page.getByText("1 consulta, 1 paciente.")).toBeVisible();
    await expect(page.getByText("1 paciente não ativou os lembretes no celular.")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: "Antônia Pereira" })).toContainText("às 14h");
    await esperarSemViolacoesDeAcessibilidade(page);
    await page.getByRole("button", { name: "Confirmar e avisar os pacientes" }).click();

    await page.waitForURL(/\/admin\/agenda\/suspensoes\/[^/]+$/);
    const telaDeAvisos = page.url();
    await expect(page.getByRole("heading", { name: "Atendimento suspenso" })).toBeVisible();
    // O aviso sem consulta ligada precisa sair (com o canal console, "Enviado"), nunca "Não enviado".
    await expect(async () => {
      await page.goto(telaDeAvisos);
      await expect(lista(page, "Enviado, ainda não visto (1)")).toContainText("Antônia Pereira", { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });

    const contexto = await browser.newContext();
    const paciente = await contexto.newPage();
    await entrarComoPaciente(paciente, "62 90000-0002");
    await expect(paciente.getByRole("region", { name: "A clínica não terá atendimento" })).toContainText(
      "Sua consulta de",
    );
    await expect(paciente.getByText(/às 14h foi cancelada porque a clínica não terá atendimento/)).toBeVisible();
    await esperarSemViolacoesDeAcessibilidade(paciente);
    await esperarBotoesGrandes(paciente);

    // O "ciente" é gravado logo depois de o recado aparecer; a tela da recepção não se atualiza sozinha.
    await expect(async () => {
      await page.goto(telaDeAvisos);
      await expect(lista(page, "Ciente (1)")).toContainText("Antônia Pereira", { timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await contexto.close();
  });

  test("tela de avisos mostra cada situação, os telefones e o “Já liguei”", async ({ page }) => {
    const cenario = await prepararBanco({ comSuspensao: true });

    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/agenda/suspensoes");
    await expect(page.getByRole("link", { name: "Atendimento suspenso" })).toHaveAttribute("aria-current", "page");
    await page.getByRole("link", { name: "Ver avisos" }).click();
    await page.waitForURL(`**/admin/agenda/suspensoes/${cenario.suspensaoId ?? ""}`);

    const precisaLigar = lista(page, "Precisa ligar (2)");
    await expect(precisaLigar).toContainText("Benedita Souza");
    await expect(precisaLigar).toContainText("Carlos Mendes");
    // Responsável primeiro, com o nome; depois o celular do próprio paciente.
    const carlos = precisaLigar.getByRole("row").filter({ hasText: "Carlos Mendes" });
    await expect(carlos.getByRole("link", { name: /^Ligar para/ })).toHaveText(["Ligar", "Ligar"]);
    await expect(carlos.getByRole("link", { name: "Ligar para Lúcia Mendes" })).toHaveAttribute(
      "href",
      "tel:+5562900000021",
    );
    await expect(carlos.getByRole("link", { name: "Ligar para o paciente" })).toHaveAttribute(
      "href",
      "tel:+5562900000012",
    );
    await expect(lista(page, "Enviado, ainda não visto (1)")).toContainText("Dalva Ramos");
    await expect(lista(page, "Ciente (1)")).toContainText("Ester Lima");
    await expect(lista(page, "Não enviado (1)")).toContainText("Fausto Rocha");
    await expect(lista(page, "Não enviado (1)")).toContainText("paciente removido");
    await esperarSemViolacoesDeAcessibilidade(page);
    await esperarSemRolagemLateral(page);
    await esperarTabelasSemRolagem(page);

    await precisaLigar
      .getByRole("row")
      .filter({ hasText: "Benedita Souza" })
      .getByRole("button", { name: "Já liguei" })
      .click();

    await expect(lista(page, "Avisado por telefone (1)")).toContainText("Benedita Souza");
    await expect(lista(page, "Precisa ligar (1)")).not.toContainText("Benedita Souza");
  });

  test("reabrir libera a agenda e mantém as consultas canceladas", async ({ page }) => {
    const cenario = await prepararBanco({ comSuspensao: true });

    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/agenda/suspensoes/${cenario.suspensaoId ?? ""}`);
    await page.getByRole("link", { name: "Reabrir" }).click();
    await expect(page.getByRole("heading", { name: "Reabrir o atendimento?" })).toBeVisible();
    await esperarSemViolacoesDeAcessibilidade(page);
    await page.getByRole("button", { name: "Reabrir o atendimento" }).click();

    await page.waitForURL(`**/admin/agenda/suspensoes/${cenario.suspensaoId ?? ""}`);
    await expect(page.getByText("Reaberto: novas marcações estão liberadas.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Reabrir" })).toHaveCount(0);
    await expect(lista(page, "Precisa ligar (2)")).toBeVisible();
  });
});
