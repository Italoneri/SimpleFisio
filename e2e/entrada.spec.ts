import { expect, test } from "@playwright/test";
import {
  alertaDoFormulario,
  entrarComoEquipe,
  entrarComoPaciente,
  esperarBotoesGrandes,
  esperarSemViolacoesDeAcessibilidade,
  informarTelefone,
  prepararBanco,
  SENHA_EQUIPE,
  codigoDaClinica,
} from "./apoio";

test.beforeEach(async () => {
  await prepararBanco();
});

test.describe("entrada do paciente", () => {
  test("entra com o código da clínica", async ({ page }) => {
    await entrarComoPaciente(page, "62 90000-0002");

    await expect(page).toHaveURL(/\/inicio$/);
  });

  test("pergunta “Quem é você?” quando o celular é compartilhado", async ({ page }) => {
    const codigo = await codigoDaClinica("62900000001");
    await informarTelefone(page, "62900000001");
    await page.getByLabel("Código de 6 números").fill(codigo);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();

    await expect(page.getByRole("heading", { name: "Quem é você?" })).toBeVisible();
    await esperarSemViolacoesDeAcessibilidade(page);
    await page.getByRole("button", { name: "José" }).click();

    await expect(page).toHaveURL(/\/inicio$/);
  });

  test("aplica a máscara no telefone enquanto a pessoa digita", async ({ page }) => {
    await page.goto("/entrar");
    const campo = page.getByLabel("Número do celular com DDD");
    await campo.pressSequentially("62900000002");

    await expect(campo).toHaveValue("(62) 90000-0002");
    await expect(campo).toHaveAttribute("inputmode", "numeric");
  });

  for (const digitado of ["062900000002", "+55 (62) 90000-0002", "5562900000002"]) {
    test(`aceita o celular digitado como ${digitado}`, async ({ page }) => {
      await page.goto("/entrar");
      const campo = page.getByLabel("Número do celular com DDD");
      await campo.pressSequentially(digitado);

      await expect(campo).toHaveValue("(62) 90000-0002");
      await page.getByRole("button", { name: "Continuar" }).click();
      await expect(page.getByRole("heading", { name: "Digite o código" })).toBeVisible();
    });
  }

  test("explica o que fazer quando o número está incompleto", async ({ page }) => {
    await page.goto("/entrar");
    await page.getByLabel("Número do celular com DDD").fill("90000-0002");
    await page.getByRole("button", { name: "Continuar" }).click();

    await expect(alertaDoFormulario(page)).toHaveText(
      "O número parece incompleto. Confira se colocou o DDD.",
    );
  });

  test("mostra a mesma tela para um número que não é de paciente", async ({ page }) => {
    await informarTelefone(page, "62 90000-0555");

    await expect(page.getByText("Digite o código que a clínica passou para este número")).toBeVisible();
    await expect(page.getByText("(62) 90000-0555")).toBeVisible();
  });

  test("avisa quando o código não confere e indica ligar para a clínica", async ({ page }) => {
    const certo = await codigoDaClinica("62 90000-0002");
    await informarTelefone(page, "62 90000-0002");
    await page.getByLabel("Código de 6 números").fill(certo === "000000" ? "111111" : "000000");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();

    await expect(alertaDoFormulario(page)).toContainText("O código não confere");

    await expect(page.getByRole("button", { name: "Enviar novo código" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Ligar para a clínica" })).toBeVisible();
  });

  test("usa teclado numérico e preenchimento automático no campo do código", async ({ page }) => {
    await informarTelefone(page, "62 90000-0002");
    const campo = page.getByLabel("Código de 6 números");

    await expect(campo).toHaveAttribute("inputmode", "numeric");
    await expect(campo).toHaveAttribute("autocomplete", "one-time-code");
  });

  test("telas de entrada passam no axe e têm botões grandes", async ({ page }) => {
    await page.goto("/entrar");
    await esperarSemViolacoesDeAcessibilidade(page);
    await esperarBotoesGrandes(page);

    await informarTelefone(page, "62 90000-0002");
    await esperarSemViolacoesDeAcessibilidade(page);
    await esperarBotoesGrandes(page);
  });
});

test.describe("entrada da equipe", () => {
  test("admin entra com e-mail e senha e cai na agenda", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");

    await expect(page).toHaveURL(/\/admin\/agenda/);
  });

  test("profissional cai na própria agenda", async ({ page }) => {
    await entrarComoEquipe(page, "ana@teste.local");

    await expect(page).toHaveURL(/\/profissional\/agenda/);
  });

  test("senha errada mostra erro sem dizer qual campo está errado", async ({ page }) => {
    await page.goto("/equipe/entrar");
    await page.getByLabel("E-mail").fill("admin@teste.local");
    await page.getByLabel("Senha").fill("errada");
    await page.getByRole("button", { name: "Entrar" }).click();

    await expect(alertaDoFormulario(page)).toHaveText("E-mail ou senha incorretos.");
  });
});

test.describe("formulário enviado antes de o JavaScript carregar", () => {
  // Em celular lento a pessoa toca no botão antes de a página terminar de carregar;
  // o navegador então envia o formulário sozinho, sem o JavaScript do aplicativo.
  test.use({ javaScriptEnabled: false });

  test("a equipe entra mesmo assim", async ({ page }) => {
    await page.goto("/equipe/entrar");
    await page.getByLabel("E-mail").fill("admin@teste.local");
    await page.getByLabel("Senha").fill(SENHA_EQUIPE);
    await page.getByRole("button", { name: "Entrar" }).click();

    await expect(page).toHaveURL(/\/admin\/agenda/);
  });

  test("o paciente chega à tela do código mesmo assim", async ({ page }) => {
    await page.goto("/entrar");
    await page.getByLabel("Número do celular com DDD").fill("62900000002");
    await page.getByRole("button", { name: "Continuar" }).click();

    await expect(page.getByRole("heading", { name: "Digite o código" })).toBeVisible();
  });
});

test.describe("endereço que não existe", () => {
  test("explica em português e oferece voltar para o início", async ({ page }) => {
    const resposta = await page.goto("/endereco-que-nao-existe");

    expect(resposta?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "Página não encontrada" })).toBeVisible();
    await esperarSemViolacoesDeAcessibilidade(page);
    await esperarBotoesGrandes(page);
    await page.getByRole("link", { name: "Voltar para o início" }).click();
    await expect(page).toHaveURL(/\/entrar$/);
  });
});
