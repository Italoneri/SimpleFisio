import { expect, test, type Page } from "@playwright/test";
import {
  alertaDoFormulario,
  diaDaqui,
  entrarComoEquipe,
  entrarComoPaciente,
  esperarSemRolagemLateral,
  esperarSemViolacoesDeAcessibilidade,
  esperarTabelasSemRolagem,
  prepararBanco,
  type Cenario,
} from "./apoio";

let cenario: Cenario;

test.beforeEach(async () => {
  cenario = await prepararBanco();
});

type NovaConsulta = { paciente: string; dia: string; hora: string };

async function preencherConsulta(page: Page, consulta: NovaConsulta): Promise<void> {
  await page.goto(`/admin/agenda/nova?dia=${consulta.dia}`);
  const campo = page.getByRole("combobox", { name: "Paciente" });
  await campo.fill(consulta.paciente);
  await campo.press("Enter");
  await page.getByLabel("Dia (ou primeiro dia da repetição)").fill(consulta.dia);
  await page.getByLabel("Horário").fill(consulta.hora);
}

async function agendar(page: Page, consulta: NovaConsulta): Promise<void> {
  await preencherConsulta(page, consulta);
  await page.getByRole("button", { name: "Agendar" }).click();
  await page.waitForURL(/\/admin\/agenda\?dia=/);
}

type RotuloDoCodigo =
  | "Código de entrada"
  | "Código do paciente"
  | "Código dos responsáveis (o mesmo para todos)"
  | "Novo código dos responsáveis"
  | `${string} tem outro cadastro na clínica e usa um código só dele(a)`;

const escapar = (texto: string): string => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Código mostrado ao admin depois do rótulo, sem o espaço do meio. */
async function codigoDoAviso(page: Page, rotulo: RotuloDoCodigo): Promise<string> {
  const aviso = (await page.getByRole("status").filter({ hasText: rotulo }).textContent()) ?? "";
  const [, inicio, fim] = new RegExp(`${escapar(rotulo)}: (\\d{3}) (\\d{3})\\.`).exec(aviso) ?? [];
  if (!inicio || !fim) throw new Error(`Nenhum "${rotulo}" no aviso`);
  return `${inicio}${fim}`;
}

async function abrirTelaDoCodigoDaClinica(page: Page, telefoneDigitado: string): Promise<void> {
  await page.goto("/entrar");
  await page.getByLabel("Número do celular com DDD").fill(telefoneDigitado);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Digite o código" })).toBeVisible();
}

/** Falha se o formulário for enviado (a Server Action é um POST) dentro de um segundo. */
async function nenhumEnvio(page: Page): Promise<void> {
  const envio = await page
    .waitForRequest((requisicao) => requisicao.method() === "POST", { timeout: 1000 })
    .then(() => "enviou", () => "não enviou");
  expect(envio).toBe("não enviou");
}

const linhaDe = (page: Page, paciente: string) => page.getByRole("row").filter({ hasText: paciente });

type NovoPaciente = { nome: string; celular?: string; responsaveis: { nome: string; celular: string }[] };

async function cadastrar(page: Page, paciente: NovoPaciente): Promise<void> {
  await page.goto("/admin/pacientes");
  await page.getByRole("link", { name: "Novo paciente" }).click();
  await page.waitForURL("**/admin/pacientes/novo");
  for (let i = 1; i < paciente.responsaveis.length; i++) {
    await page.getByRole("button", { name: "Novo responsável" }).click();
  }
  await page.getByLabel("Nome completo").fill(paciente.nome);
  if (paciente.celular) await page.getByLabel("Celular com DDD").fill(paciente.celular);
  for (const [i, responsavel] of paciente.responsaveis.entries()) {
    await page.getByLabel(`Nome do responsável ${i + 1}`).fill(responsavel.nome);
    await page.getByLabel(`Celular do responsável ${i + 1}`).fill(responsavel.celular);
  }
  await page.getByRole("button", { name: "Cadastrar" }).click();
}

test.describe("painel do admin", () => {
  test("lista sem o formulário e abre o cadastro pelo botão Novo paciente", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes");
    await expect(page.getByLabel("Nome completo")).toHaveCount(0);
    await esperarSemViolacoesDeAcessibilidade(page);

    await page.getByRole("link", { name: "Novo paciente" }).click();
    await page.waitForURL("**/admin/pacientes/novo");
    await expect(page.getByRole("heading", { name: "Novo paciente", level: 1 })).toBeVisible();
    await esperarSemViolacoesDeAcessibilidade(page);
  });

  for (const quantidade of [0, 1, 2]) {
    test(`cadastra paciente com ${quantidade} responsável(is)`, async ({ page }) => {
      const responsaveis = Array.from({ length: quantidade }, (_, i) => ({
        nome: `Responsável Teste ${i + 1}`,
        celular: `6290000010${i}`,
      }));
      await entrarComoEquipe(page, "admin@teste.local");
      await cadastrar(page, { nome: "Zélia Tavares", celular: quantidade === 0 ? "62900000099" : undefined, responsaveis });

      await expect(page.getByRole("status")).toContainText("Zélia Tavares foi cadastrado(a)");
      await expect(page.getByLabel("Nome completo")).toHaveValue("");
      await expect(page.getByLabel(/^Nome do responsável \d$/)).toHaveCount(1);

      await page.goto("/admin/pacientes");
      await expect(linhaDe(page, "Zélia Tavares")).toBeVisible();
      if (quantidade > 0) {
        await expect(linhaDe(page, "Zélia Tavares")).toContainText(
          quantidade === 1 ? "1 responsável" : `${quantidade} responsáveis`,
        );
      }
    });
  }

  test("Voltar para pacientes fica no topo do cadastro", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes/novo");
    const voltar = page.getByRole("link", { name: "Voltar para pacientes" });
    await expect(voltar).toBeInViewport();
    const [topoDoVoltar, topoDoFormulario] = await Promise.all([
      voltar.evaluate((e) => e.getBoundingClientRect().top),
      page.locator("main form").evaluate((e) => e.getBoundingClientRect().top),
    ]);
    expect(topoDoVoltar).toBeLessThan(topoDoFormulario);
    const alturaDoVoltar = await voltar.evaluate((e) => e.getBoundingClientRect().height);
    expect(alturaDoVoltar).toBeGreaterThanOrEqual(56);

    await voltar.click();
    await page.waitForURL("**/admin/pacientes");
  });

  test("Voltar para a agenda fica no topo da nova consulta", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/agenda/nova");
    const voltar = page.getByRole("link", { name: "Voltar para a agenda" });
    await expect(voltar).toBeInViewport();
    const [topoDoVoltar, topoDoFormulario] = await Promise.all([
      voltar.evaluate((e) => e.getBoundingClientRect().top),
      page.locator("main form").evaluate((e) => e.getBoundingClientRect().top),
    ]);
    expect(topoDoVoltar).toBeLessThan(topoDoFormulario);
    await expect(page.getByLabel("Domingo", { exact: true })).toBeVisible();

    await voltar.click();
    await page.waitForURL("**/admin/agenda?dia=*");
  });

  test("Novo responsável some na terceira linha", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes/novo");
    const novoResponsavel = page.getByRole("button", { name: "Novo responsável" });
    await novoResponsavel.click();
    await expect(page.getByLabel("Nome do responsável 2")).toBeFocused();
    await novoResponsavel.click();
    await expect(page.getByLabel("Nome do responsável 3")).toBeFocused();
    await expect(novoResponsavel).toHaveCount(0);
  });

  test("tirar a linha do meio mantém as outras", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes/novo");
    await page.getByRole("button", { name: "Novo responsável" }).click();
    await expect(page.getByLabel("Nome do responsável 2")).toBeVisible();
    await page.getByRole("button", { name: "Novo responsável" }).click();
    await expect(page.getByLabel("Nome do responsável 3")).toBeVisible();
    const nomes = ["Aurora Alves", "Beto Barros", "Cida Campos"];
    for (const [i, nome] of nomes.entries()) {
      await page.getByLabel(`Nome do responsável ${i + 1}`).fill(nome);
      await page.getByLabel(`Celular do responsável ${i + 1}`).fill(`6290000020${i}`);
    }

    await page.getByRole("button", { name: "Tirar o responsável 2" }).click();
    await expect(page.getByLabel("Nome do responsável 2")).toBeFocused();
    await expect(page.getByLabel("Nome do responsável 2")).toHaveValue("Cida Campos");
    await expect(page.getByLabel("Celular do responsável 2")).toHaveValue("(62) 90000-0202");
    await expect(page.getByLabel(/^Nome do responsável \d$/)).toHaveCount(2);

    await page.getByLabel("Nome completo").fill("Paciente Do Meio");
    await page.getByRole("button", { name: "Cadastrar" }).click();
    await expect(page.getByRole("status")).toContainText("Paciente Do Meio foi cadastrado(a)");

    await page.goto("/admin/pacientes");
    await page.getByRole("row").filter({ hasText: "Paciente Do Meio" }).getByRole("link", { name: /Abrir/ }).click();
    await expect(page.getByText("Aurora Alves").first()).toBeVisible();
    await expect(page.getByText("Cida Campos").first()).toBeVisible();
    await expect(page.getByText("Beto Barros")).toHaveCount(0);
    await expect(page.getByText("(62) 90000-0202").first()).toBeVisible();
    await expect(page.getByText("(62) 90000-0201")).toHaveCount(0);
  });

  test("tirar a última linha leva o foco para a linha de cima", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes/novo");
    await page.getByRole("button", { name: "Novo responsável" }).click();
    await expect(page.getByLabel("Nome do responsável 2")).toBeFocused();

    await page.getByRole("button", { name: "Tirar o responsável 2" }).click();

    await expect(page.getByLabel("Nome do responsável 1")).toBeFocused();
  });

  test("cadastra paciente só com nome e celular", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes/novo");
    await page.getByLabel("Nome completo").fill("Sebastião Oliveira");
    await page.getByLabel("Celular com DDD").fill("62900000003");
    await page.getByRole("button", { name: "Cadastrar" }).click();

    await expect(page.getByRole("status")).toContainText("Sebastião Oliveira foi cadastrado");
    await page.goto("/admin/pacientes");
    await expect(linhaDe(page, "Sebastião Oliveira")).toContainText("(62) 90000-0003");
  });

  test("cadastra paciente, recebe o código de entrada e o paciente entra com ele", async ({ page, browser }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes/novo");
    await page.getByLabel("Nome completo").fill("Paciente Novo");
    await page.getByLabel("Celular com DDD").fill("62900000777");
    await page.getByRole("button", { name: "Cadastrar" }).click();
    await expect(page.getByRole("status")).toContainText("Código de entrada");
    await expect(page.getByRole("status")).toContainText("instalar o aplicativo na tela inicial");
    const codigo = await codigoDoAviso(page, "Código de entrada");

    const contexto = await browser.newContext();
    const paciente = await contexto.newPage();
    await abrirTelaDoCodigoDaClinica(paciente, "62900000777");
    await expect(paciente.getByText("O código da clínica vale por 24 horas.")).toBeVisible();
    await expect(paciente.getByRole("button", { name: "Enviar novo código" })).toHaveCount(0);
    await paciente.getByLabel("Código de 6 números").fill(codigo);
    await paciente.getByRole("button", { name: "Entrar", exact: true }).click();

    await paciente.waitForURL("**/inicio");
    await contexto.close();
  });

  test("cadastra paciente com responsável e sem celular e mostra só o código dos responsáveis", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes/novo");
    await page.getByLabel("Nome completo").fill("Raimundo Costa");
    await page.getByLabel("Nome do responsável 1").fill("Ana Filha");
    await page.getByLabel("Celular do responsável 1").fill("62900000077");
    await page.getByRole("button", { name: "Cadastrar" }).click();

    await expect(page.getByRole("status")).toContainText("Código dos responsáveis (o mesmo para todos):");
    await expect(page.getByRole("status")).not.toContainText("Código do paciente");
    await page.goto("/admin/pacientes");
    await expect(linhaDe(page, "Raimundo Costa")).toContainText("Sem celular próprio");
    await expect(linhaDe(page, "Raimundo Costa")).toContainText("1 responsável");
  });

  test("cadastro com paciente e 2 responsáveis mostra dois códigos e os dois responsáveis entram com o mesmo", async ({
    page,
    browser,
  }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await cadastrar(page, {
      nome: "Zélia Tavares",
      celular: "62900000099",
      responsaveis: [
        { nome: "Ana Filha", celular: "62900000077" },
        { nome: "Bia Filha", celular: "62900000078" },
      ],
    });
    await expect(page.getByRole("status")).toContainText("Zélia Tavares foi cadastrado(a). Código do paciente:");
    expect(await codigoDoAviso(page, "Código do paciente")).toHaveLength(6);
    const codigo = await codigoDoAviso(page, "Código dos responsáveis (o mesmo para todos)");

    for (const celular of ["62900000077", "62900000078"]) {
      const contexto = await browser.newContext();
      const responsavel = await contexto.newPage();
      await abrirTelaDoCodigoDaClinica(responsavel, celular);
      await responsavel.getByLabel("Código de 6 números").fill(codigo);
      await responsavel.getByRole("button", { name: "Entrar", exact: true }).click();
      await responsavel.waitForURL("**/inicio");
      await expect(responsavel.getByRole("heading", { name: "Consultas de Zélia" })).toBeVisible();
      await contexto.close();
    }
  });

  test("responsável entra com o código do celular dele e vê as consultas de quem acompanha", async ({ page, browser }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/pacientes/${cenario.antoniaId}`);
    // O celular do casal Maria e José passa a acompanhar também a Antônia.
    await page.getByLabel("Nome do novo responsável").fill("Maria das Dores Silva");
    await page.getByLabel("Celular do novo responsável").fill("62900000001");
    await page.getByRole("button", { name: "Adicionar responsável" }).click();
    await expect(page.getByRole("status")).toContainText("agora acompanha este paciente");
    // O número já alcança Maria e José: recebe um código só dele, e não o dos responsáveis.
    await expect(page.getByRole("status")).not.toContainText("Novo código dos responsáveis");
    await expect(page.getByRole("status")).toContainText("Vale até");
    const codigo = await codigoDoAviso(page, "Maria das Dores Silva tem outro cadastro na clínica e usa um código só dele(a)");
    await esperarSemViolacoesDeAcessibilidade(page);

    const contexto = await browser.newContext();
    const responsavel = await contexto.newPage();
    await abrirTelaDoCodigoDaClinica(responsavel, "62900000001");
    await responsavel.getByLabel("Código de 6 números").fill(codigo);
    await responsavel.getByRole("button", { name: "Entrar", exact: true }).click();

    await expect(responsavel.getByRole("heading", { name: "De quem você quer ver as consultas?" })).toBeVisible();
    await esperarSemViolacoesDeAcessibilidade(responsavel);
    await responsavel.getByRole("button", { name: "Antônia — você acompanha" }).click();
    await responsavel.waitForURL("**/inicio");
    await expect(responsavel.getByRole("heading", { name: "Consultas de Antônia" })).toBeVisible();
    await expect(responsavel.getByText("Olá,")).toHaveCount(0);
    await contexto.close();
  });

  test("remove o responsável com confirmação em página própria", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/pacientes/${cenario.antoniaId}`);
    await page.getByLabel("Nome do novo responsável").fill("Ana Filha");
    await page.getByLabel("Celular do novo responsável").fill("62900000077");
    await page.getByRole("button", { name: "Adicionar responsável" }).click();
    await expect(page.getByRole("status")).toContainText("agora acompanha este paciente");

    await page.getByRole("link", { name: /Remover responsável/ }).click();
    await expect(page.getByRole("heading", { name: /Remover Ana Filha como responsável/ })).toBeVisible();
    await page.getByRole("button", { name: "Remover responsável" }).click();

    await page.waitForURL(new RegExp(`/admin/pacientes/${cenario.antoniaId}$`));
    await expect(page.getByText("Nenhum responsável cadastrado.")).toBeVisible();
  });

  test("mostra quem ativou os lembretes e filtra só quem não ativou", async ({ page }) => {
    await prepararBanco({ comLembretesDaMaria: true });
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes");
    await expect(linhaDe(page, "Maria das Dores Silva")).toContainText("Ativado em");
    await expect(linhaDe(page, "Antônia Pereira")).toContainText("Não ativado");

    await page.getByLabel("Só quem não ativou os lembretes").check();

    await page.waitForURL(/semLembretes=1/);
    await expect(linhaDe(page, "Maria das Dores Silva")).toHaveCount(0);
    await expect(linhaDe(page, "Antônia Pereira")).toBeVisible();
    await esperarSemViolacoesDeAcessibilidade(page);
    await esperarTabelasSemRolagem(page);
  });

  test("filtra enquanto digita, sem recarregar nem voltar para o topo", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 500 });
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes");
    await page.evaluate(() => {
      (window as Window & { semRecarregar?: boolean }).semRecarregar = true;
    });
    const campo = page.getByLabel("Procurar pelo nome");
    await page.evaluate(() => window.scrollTo(0, 80));
    const rolagem = await page.evaluate(() => window.scrollY);
    expect(rolagem).toBeGreaterThan(0);

    await campo.pressSequentially("antonia");

    await page.waitForURL(/busca=antonia/);
    await expect(linhaDe(page, "Maria das Dores Silva")).toHaveCount(0);
    await expect(linhaDe(page, "Antônia Pereira")).toBeVisible();
    expect(await page.evaluate(() => (window as Window & { semRecarregar?: boolean }).semRecarregar)).toBe(true);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - rolagem)).toBeLessThanOrEqual(1);
    await expect(campo).toBeFocused();
    await expect(page.getByRole("button", { name: "Procurar" })).toHaveCount(0);
  });

  test("o menu Pacientes limpa a busca e o filtro", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes");
    const campo = page.getByLabel("Procurar pelo nome");
    const semLembretes = page.getByLabel("Só quem não ativou os lembretes");
    await campo.pressSequentially("antonia");
    await page.waitForURL(/busca=antonia/);
    await semLembretes.check();
    await page.waitForURL(/semLembretes=1/);

    await page.getByRole("navigation", { name: "Menu da equipe" }).getByRole("link", { name: "Pacientes" }).click();

    await page.waitForURL(/\/admin\/pacientes$/);
    await expect(linhaDe(page, "Maria das Dores Silva")).toBeVisible();
    await expect(campo).toHaveValue("");
    await expect(semLembretes).not.toBeChecked();
  });

  test("responde igual ao código errado, tenha o número código da clínica ou não", async ({ page, browser }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/pacientes/${cenario.antoniaId}`);
    await page.getByRole("button", { name: "Gerar novo código do paciente" }).click();
    await expect(page.getByRole("status")).toContainText("Código de entrada");
    const certo = await codigoDoAviso(page, "Código de entrada");
    const errado = certo === "000000" ? "111111" : "000000";

    const contexto = await browser.newContext();
    const visitante = await contexto.newPage();
    const respostas: string[] = [];
    for (const numero of ["62900000002", "62900000555"]) {
      await abrirTelaDoCodigoDaClinica(visitante, numero);
      await visitante.getByLabel("Código de 6 números").fill(errado);
      await visitante.getByRole("button", { name: "Entrar", exact: true }).click();
      respostas.push((await alertaDoFormulario(visitante).textContent()) ?? "");
    }

    expect(respostas[0]).toContain("O código não confere ou não vale mais");
    expect(respostas[1]).toBe(respostas[0]);
    await contexto.close();
  });

  test("gera novo código na página do paciente e mostra a validade", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/pacientes/${cenario.antoniaId}`);
    const secao = page.getByRole("region", { name: "Códigos de entrada" });
    await expect(secao).toContainText("Nenhum código ativo");

    await secao.getByRole("button", { name: "Gerar novo código do paciente" }).click();

    const aviso = secao.getByRole("status");
    await expect(aviso).toContainText("Código de entrada");
    expect(await codigoDoAviso(page, "Código de entrada")).toHaveLength(6);
    const linhas = (await aviso.innerText()).split("\n").map((linha) => linha.trim());
    expect(linhas[0]).toMatch(/^Código de entrada: \d{3} \d{3}\. Vale até .+\.$/);
    expect(linhas.slice(1)).toEqual([
      "1) Peça para o paciente instalar o aplicativo na tela inicial.",
      "2) Peça para abrir o aplicativo pelo ícone.",
      "3) Só então digitar o celular e o código.",
    ]);
    await expect(aviso).not.toContainText("Anote agora");
    await expect(secao).toContainText("Há um código ativo, válido até");
    await esperarSemViolacoesDeAcessibilidade(page);
  });

  test("gera novo código dos responsáveis na ficha", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/pacientes/${cenario.antoniaId}`);
    await page.getByLabel("Nome do novo responsável").fill("Ana Filha");
    await page.getByLabel("Celular do novo responsável").fill("62900000077");
    await page.getByRole("button", { name: "Adicionar responsável" }).click();
    await expect(page.getByRole("status")).toContainText("agora acompanha este paciente");
    const secao = page.getByRole("region", { name: "Códigos de entrada" });
    await expect(secao).toContainText("Ana Filha · (62) 90000-0077: há um código ativo, válido até");

    await secao.getByRole("button", { name: "Gerar novo código dos responsáveis" }).click();

    await expect(secao.getByRole("status")).toContainText("Novo código dos responsáveis:");
    await expect(secao.getByRole("status")).toContainText("Quem já entrou continua conectado");
    await esperarSemViolacoesDeAcessibilidade(page);
  });

  test("agenda escolhendo o paciente só pelo teclado, sem acento", async ({ page }) => {
    const dia = diaDaqui(2);
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/agenda/nova?dia=${dia}`);
    const campo = page.getByRole("combobox", { name: "Paciente" });

    await campo.pressSequentially("antonia");
    await expect(page.getByRole("option", { name: "Antônia Pereira" })).toHaveAttribute("aria-selected", "true");
    await esperarSemViolacoesDeAcessibilidade(page);
    await campo.press("Enter");
    await expect(campo).toHaveAttribute("aria-expanded", "false");
    await expect(campo).toHaveValue("Antônia Pereira");
    await esperarSemViolacoesDeAcessibilidade(page);

    await page.getByLabel("Horário").fill("10:00");
    await page.getByRole("button", { name: "Agendar" }).click();
    await page.waitForURL(/\/admin\/agenda\?dia=/);
    await expect(linhaDe(page, "Antônia Pereira")).toContainText("10h");
  });

  test("acha por parte do nome e diz quando não há ninguém", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/agenda/nova");
    const campo = page.getByRole("combobox", { name: "Paciente" });

    await campo.fill("silva");
    await expect(page.getByRole("option")).toHaveCount(2);
    await expect(page.getByRole("option", { name: "Maria das Dores Silva" })).toBeVisible();
    await expect(page.getByRole("option", { name: "José Silva" })).toBeVisible();

    await campo.press("ArrowDown");
    await expect(page.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
    await campo.press("ArrowUp");
    await expect(page.getByRole("option").nth(0)).toHaveAttribute("aria-selected", "true");
    await campo.press("Escape");
    await expect(campo).toHaveAttribute("aria-expanded", "false");
    await campo.press("ArrowDown");
    await expect(campo).toHaveAttribute("aria-expanded", "true");

    await campo.fill("xyz");
    await expect(page.getByText("Nenhum paciente com esse nome")).toBeVisible();
    await expect(page.getByRole("option")).toHaveCount(0);
  });

  test("depois de escolher, reabre a lista com um nome em destaque e Enter não agenda", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/agenda/nova?dia=${diaDaqui(2)}`);
    await page.getByLabel("Horário").fill("10:00");
    const campo = page.getByRole("combobox", { name: "Paciente" });
    await campo.fill("silva");
    await campo.press("ArrowDown");
    await campo.press("Enter");
    await expect(campo).toHaveValue("Maria das Dores Silva");

    await campo.press("ArrowDown");
    await expect(campo).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("option", { name: "Maria das Dores Silva" })).toHaveAttribute("aria-selected", "true");
    const envio = nenhumEnvio(page);
    await campo.press("Enter");

    await expect(campo).toHaveAttribute("aria-expanded", "false");
    await expect(campo).toHaveValue("Maria das Dores Silva");
    await envio;
  });

  test("Enter com a lista aberta e sem nome não envia o formulário", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/agenda/nova?dia=${diaDaqui(2)}`);
    await page.getByLabel("Horário").fill("10:00");
    const campo = page.getByRole("combobox", { name: "Paciente" });
    await campo.fill("xyz");
    await campo.press("ArrowDown");
    await expect(page.getByText("Nenhum paciente com esse nome")).toBeVisible();

    const envio = nenhumEnvio(page);
    await campo.press("Enter");

    await envio;
    await expect(alertaDoFormulario(page)).toHaveCount(0);
  });

  test("recusa agendar sem escolher na lista", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/agenda/nova?dia=${diaDaqui(2)}`);
    const campo = page.getByRole("combobox", { name: "Paciente" });
    await campo.fill("Antônia Pereira");
    await campo.press("Enter");

    await campo.press("Backspace");
    await page.getByLabel("Horário").fill("10:00");
    await page.getByRole("button", { name: "Agendar" }).click();

    await expect(alertaDoFormulario(page)).toHaveText("Escolha o paciente na lista.");
  });

  test("agenda dois pacientes no mesmo horário, sem limite", async ({ page }) => {
    const dia = diaDaqui(2);
    await entrarComoEquipe(page, "admin@teste.local");
    await agendar(page, { paciente: "Antônia Pereira", dia, hora: "14:00" });
    await agendar(page, { paciente: "José Silva", dia, hora: "14:00" });

    await expect(linhaDe(page, "Antônia Pereira")).toContainText("14h");
    await expect(linhaDe(page, "Antônia Pereira")).toContainText("Agendada");
    await expect(linhaDe(page, "José Silva")).toContainText("14h");
  });

  test("avisa quando o paciente já tem consulta no horário, sem gravar nada", async ({ page }) => {
    const dia = diaDaqui(2);
    await entrarComoEquipe(page, "admin@teste.local");
    await agendar(page, { paciente: "Antônia Pereira", dia, hora: "14:00" });

    await preencherConsulta(page, { paciente: "Antônia Pereira", dia, hora: "14:20" });
    await page.getByRole("button", { name: "Agendar" }).click();

    await expect(alertaDoFormulario(page)).toContainText("Conflito de horário, nada foi gravado");
    await expect(alertaDoFormulario(page)).toContainText("o paciente já está marcado neste horário");
  });

  test("nova consulta pede só paciente, dia e horário", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/agenda/nova");

    await expect(page.getByLabel("Paciente")).toBeVisible();
    await expect(page.getByLabel("Profissional")).toHaveCount(0);
    await expect(page.getByLabel("Sala (opcional)")).toHaveCount(0);
  });

  test("marca a consulta como realizada depois do horário", async ({ page }) => {
    const ontem = diaDaqui(-1);
    await entrarComoEquipe(page, "admin@teste.local");
    await agendar(page, { paciente: "Antônia Pereira", dia: ontem, hora: "09:00" });

    await page.getByRole("button", { name: /Realizada.*Antônia Pereira/ }).click();

    await expect(linhaDe(page, "Antônia Pereira")).toContainText("Realizada");
  });

  test("cria conta na equipe sem escolher perfil", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.getByRole("link", { name: "Equipe" }).click();
    await page.getByLabel("Nome completo").fill("Carla Dias");
    await page.getByLabel("E-mail").fill("carla@teste.local");
    await page.getByLabel("Senha inicial").fill("senha-inicial-123");
    await expect(page.getByLabel("Perfil")).toHaveCount(0);
    await page.getByRole("button", { name: "Criar conta" }).click();

    await expect(page.getByRole("status")).toContainText("Conta de Carla Dias criada");
    await expect(linhaDe(page, "Carla Dias")).toContainText("Ativa");
  });

  test("mostra e esconde a senha digitada", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.getByRole("link", { name: "Equipe" }).click();
    const senha = page.getByLabel("Senha inicial");
    const mostrar = page.getByRole("button", { name: "Mostrar senha" });
    await senha.fill("senha-inicial-123");
    await expect(senha).toHaveAttribute("type", "password");
    await expect(mostrar).toHaveAttribute("aria-pressed", "false");

    await mostrar.click();
    await expect(senha).toHaveAttribute("type", "text");
    await expect(senha).toHaveValue("senha-inicial-123");
    await expect(mostrar).toHaveAttribute("aria-pressed", "true");

    await mostrar.click();
    await expect(senha).toHaveAttribute("type", "password");
    await esperarSemViolacoesDeAcessibilidade(page);
  });

  test("troca o dia pela lista da semana, com (hoje) no dia atual", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/agenda");
    const seletor = page
      .getByRole("navigation", { name: "Período da agenda" })
      .locator("details")
      .filter({ hasText: "Trocar o dia" });
    await expect(seletor.locator("summary")).toContainText("(hoje)");

    await seletor.locator("summary").click();
    await expect(seletor.getByRole("listitem")).toHaveCount(7);
    await expect(seletor.getByRole("listitem").filter({ hasText: "(hoje)" })).toHaveCount(1);
    await seletor.getByRole("link", { name: "Próxima semana" }).click();

    await page.waitForURL(new RegExp(`dia=${diaDaqui(7)}`));
    await expect(seletor.locator("summary")).not.toContainText("(hoje)");
  });

  test("cria sessões recorrentes e mostra todas na visão de semana", async ({ page }) => {
    const dia = diaDaqui(1);
    await entrarComoEquipe(page, "admin@teste.local");
    await preencherConsulta(page, { paciente: "Antônia Pereira", dia, hora: "10:00" });
    for (const diaDaSemana of ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"]) {
      await page.getByLabel(diaDaSemana, { exact: true }).check();
    }
    await page.getByLabel("Por quantas semanas").fill("1");
    await page.getByRole("button", { name: "Agendar" }).click();
    await page.waitForURL(/\/admin\/agenda\?dia=/);

    await page.goto(`/admin/agenda?dia=${dia}&visao=semana`);
    await expect(page.getByRole("heading", { name: "Agenda" })).toBeVisible();
    const naSemana = await linhaDe(page, "Antônia Pereira").count();
    await page.goto(`/admin/agenda?dia=${diaDaqui(8)}&visao=semana`);
    await expect(page.getByRole("heading", { name: "Agenda" })).toBeVisible();
    const naSemanaSeguinte = await linhaDe(page, "Antônia Pereira").count();

    // Seis dias úteis seguidos a partir de amanhã, divididos entre esta semana e a próxima.
    expect(naSemana + naSemanaSeguinte).toBe(6);
  });

  test("marca uma das datas da repetição em outro horário", async ({ page }) => {
    const dia = diaDaqui(1);
    await entrarComoEquipe(page, "admin@teste.local");
    await preencherConsulta(page, { paciente: "Antônia Pereira", dia, hora: "08:00" });
    const horarios = page.getByRole("group", { name: "Horário de cada data" });
    await expect(horarios).toHaveCount(0);

    for (const diaDaSemana of ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"]) {
      await page.getByLabel(diaDaSemana, { exact: true }).check();
    }
    await page.getByLabel("Por quantas semanas").fill("1");
    const campos = horarios.locator('input[type="time"]');
    await expect(campos).toHaveCount(7);
    await expect(campos.nth(1)).toHaveValue("08:00");
    await campos.nth(1).fill("10:30");
    await expect(horarios.getByText("(horário diferente)")).toHaveCount(1);
    await esperarSemRolagemLateral(page);
    await esperarSemViolacoesDeAcessibilidade(page);
    await page.getByRole("button", { name: "Agendar" }).click();
    await page.waitForURL(/\/admin\/agenda\?dia=/);

    await expect(linhaDe(page, "Antônia Pereira")).toContainText("8h");
    await page.goto(`/admin/agenda?dia=${diaDaqui(2)}`);
    await expect(linhaDe(page, "Antônia Pereira")).toContainText("10h30");
  });

  test("remarca e depois cancela, com confirmação em página própria", async ({ page }) => {
    const dia = diaDaqui(2);
    const novoDia = diaDaqui(3);
    await entrarComoEquipe(page, "admin@teste.local");
    await agendar(page, { paciente: "Antônia Pereira", dia, hora: "14:00" });

    await page.getByRole("link", { name: /Abrir.*Antônia Pereira/ }).click();
    await page.getByLabel("Novo dia").fill(novoDia);
    await page.getByLabel("Novo horário").fill("15:30");
    await page.getByRole("button", { name: "Remarcar" }).click();
    await page.waitForURL(new RegExp(`dia=${novoDia}`));
    await expect(linhaDe(page, "Antônia Pereira")).toContainText("15h30");

    await page.getByRole("link", { name: /Abrir.*Antônia Pereira/ }).click();
    await page.getByRole("link", { name: "Cancelar esta consulta…" }).click();
    await expect(page.getByRole("heading", { name: "Cancelar consulta?" })).toBeVisible();
    await page.getByRole("button", { name: "Cancelar só esta consulta" }).click();
    await page.waitForURL(/\/admin\/agenda$/);

    await page.goto(`/admin/agenda?dia=${novoDia}`);
    await expect(linhaDe(page, "Antônia Pereira")).toContainText("Cancelada");
  });

  test("registra no log o aviso enviado ao paciente quando a consulta é marcada", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await agendar(page, { paciente: "Antônia Pereira", dia: diaDaqui(2), hora: "14:00" });

    // O envio acontece logo depois da resposta; a tela é recarregada até o registro aparecer.
    await expect(async () => {
      await page.goto("/admin/lembretes");
      const linha = page.getByRole("row").filter({ hasText: "Consulta marcada" });
      await expect(linha).toContainText("Antônia", { timeout: 1000 });
      await expect(linha).toContainText("Enviado", { timeout: 1000 });
      await expect(linha).not.toContainText("Pereira", { timeout: 1000 });
    }).toPass({ timeout: 20_000 });

    await esperarSemViolacoesDeAcessibilidade(page);
    await esperarSemRolagemLateral(page);
  });

  test("aceita telefone fixo como número oficial da clínica e mostra ao paciente", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/configuracoes");
    const campo = page.getByLabel("Telefone oficial");
    await campo.fill("");
    await campo.pressSequentially("6239461000");
    await expect(campo).toHaveValue("(62) 3946-1000");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByRole("status")).toContainText("Configurações salvas");

    await page.goto("/e-a-clinica");
    await expect(page.getByText("(62) 3946-1000")).toBeVisible();
  });

  test("linkDoMapaNasConfiguracoesApareceNoInicio", async ({ page }) => {
    const link = "https://maps.app.goo.gl/AbC123xyz";
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/configuracoes");
    await page.getByLabel("Link do Google Maps (opcional)").fill("https://exemplo.com/maps");
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(alertaDoFormulario(page)).toContainText("Link do Google Maps");

    await page.getByLabel("Link do Google Maps (opcional)").fill(link);
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByRole("status")).toContainText("Configurações salvas");
    await agendar(page, { paciente: "Antônia Pereira", dia: diaDaqui(2), hora: "14:00" });

    await page.context().clearCookies();
    await entrarComoPaciente(page, "62 90000-0002");
    await expect(page.getByRole("link", { name: "Ver no Maps" })).toHaveAttribute("href", link);
    await esperarSemViolacoesDeAcessibilidade(page);
  });

  test("telas principais do admin passam no axe", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await agendar(page, { paciente: "Antônia Pereira", dia: diaDaqui(2), hora: "14:00" });
    await esperarSemViolacoesDeAcessibilidade(page);
    await esperarSemRolagemLateral(page);
    await esperarTabelasSemRolagem(page);

    const rotas = [
      "/admin/agenda/nova",
      "/admin/pacientes",
      `/admin/pacientes/${cenario.antoniaId}`,
      "/admin/equipe",
      "/admin/lembretes",
      "/admin/auditoria",
      "/admin/configuracoes",
    ];
    for (const rota of rotas) {
      await page.goto(rota);
      await esperarSemViolacoesDeAcessibilidade(page);
      await esperarSemRolagemLateral(page);
      await esperarTabelasSemRolagem(page);
    }
  });
});

test.describe("autorização entre perfis", () => {
  test("paciente não abre o painel da equipe", async ({ page }) => {
    await entrarComoPaciente(page, "62 90000-0002");

    for (const rota of ["/admin/agenda", "/admin/pacientes", "/admin/equipe"]) {
      // Sem sessão de equipe, o pedido vai para a entrada da equipe, que devolve o paciente ao Início.
      await page.goto(rota);
      await expect(page).toHaveURL(/\/inicio$/);
      await expect(page.getByText("painel da equipe")).toHaveCount(0);
    }
  });

  test("equipe não abre a área do paciente", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/inicio");

    // Sem sessão de paciente, o pedido volta para o painel da própria equipe.
    await expect(page).toHaveURL(/\/admin\/agenda$/);
    await expect(page.getByRole("heading", { name: "Início" })).toHaveCount(0);
  });

  test("visitante sem sessão é mandado para a tela de entrada", async ({ page }) => {
    await page.goto("/admin/agenda");
    await expect(page).toHaveURL(/\/equipe\/entrar$/);

    await page.goto("/inicio");
    await expect(page).toHaveURL(/\/entrar$/);
  });
});
