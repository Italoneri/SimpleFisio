import { expect, test, type Page } from "@playwright/test";
import {
  alertaDoFormulario,
  diaDaqui,
  entrarComoEquipe,
  entrarComoPaciente,
  esperarSemRolagemLateral,
  esperarSemViolacoesDeAcessibilidade,
  esperarTabelasSemRolagem,
  pedirCodigo,
  prepararBanco,
  type Cenario,
} from "./apoio";

let cenario: Cenario;

test.beforeEach(async () => {
  cenario = await prepararBanco();
});

type NovaConsulta = { paciente: string; profissional: string; dia: string; hora: string; sala?: string };

async function preencherConsulta(page: Page, consulta: NovaConsulta): Promise<void> {
  await page.goto(`/admin/agenda/nova?dia=${consulta.dia}`);
  await page.getByLabel("Paciente").selectOption({ label: consulta.paciente });
  await page.getByLabel("Profissional").selectOption({ label: consulta.profissional });
  if (consulta.sala) await page.getByLabel("Sala (opcional)").selectOption({ label: consulta.sala });
  await page.getByLabel("Dia (ou primeiro dia da repetição)").fill(consulta.dia);
  await page.getByLabel("Horário").fill(consulta.hora);
}

async function agendar(page: Page, consulta: NovaConsulta): Promise<void> {
  await preencherConsulta(page, consulta);
  await page.getByRole("button", { name: "Agendar" }).click();
  await page.waitForURL(/\/admin\/agenda\?dia=/);
}

/** Código de entrada mostrado ao admin, sem o espaço do meio. */
async function codigoDoAviso(page: Page): Promise<string> {
  const aviso = (await page.getByRole("status").filter({ hasText: "Código de entrada" }).textContent()) ?? "";
  const [, inicio, fim] = /Código de entrada: (\d{3}) (\d{3})\./.exec(aviso) ?? [];
  if (!inicio || !fim) throw new Error("Nenhum código de entrada no aviso");
  return `${inicio}${fim}`;
}

async function abrirTelaDoCodigoDaClinica(page: Page, telefoneDigitado: string): Promise<void> {
  await page.goto("/entrar");
  await page.getByLabel("Número do celular com DDD").fill(telefoneDigitado);
  await page.getByRole("button", { name: "Já tenho um código da clínica" }).click();
  await expect(page.getByRole("heading", { name: "Digite o código" })).toBeVisible();
}

const linhaDe = (page: Page, paciente: string) => page.getByRole("row").filter({ hasText: paciente });

test.describe("painel do admin", () => {
  test("cadastra paciente só com nome e celular", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes");
    await page.getByLabel("Nome completo").fill("Sebastião Oliveira");
    await page.getByLabel("Celular com DDD").fill("62900000003");
    await page.getByRole("button", { name: "Cadastrar" }).click();

    await expect(page.getByRole("status")).toContainText("Sebastião Oliveira foi cadastrado");
    await expect(linhaDe(page, "Sebastião Oliveira")).toContainText("(62) 90000-0003");
  });

  test("cadastra paciente, recebe o código de entrada e o paciente entra com ele", async ({ page, browser }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/pacientes");
    await page.getByLabel("Nome completo").fill("Paciente Novo");
    await page.getByLabel("Celular com DDD").fill("62900000777");
    await page.getByRole("button", { name: "Cadastrar" }).click();
    await expect(page.getByRole("status")).toContainText("Código de entrada");
    const codigo = await codigoDoAviso(page);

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

  test("entra com o código da clínica mesmo depois de esgotar os pedidos de SMS", async ({ page, browser }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/pacientes/${cenario.antoniaId}`);
    await page.getByRole("button", { name: "Gerar novo código" }).click();
    await expect(page.getByRole("status")).toContainText("Anote agora");
    const codigo = await codigoDoAviso(page);

    const contexto = await browser.newContext();
    const paciente = await contexto.newPage();
    for (let pedido = 0; pedido < 3; pedido += 1) await pedirCodigo(paciente, "62900000002");
    await abrirTelaDoCodigoDaClinica(paciente, "62900000002");
    await paciente.getByLabel("Código de 6 números").fill(codigo);
    await paciente.getByRole("button", { name: "Entrar", exact: true }).click();

    await paciente.waitForURL("**/inicio");
    await contexto.close();
  });

  test("responde igual ao código errado, tenha o número código da clínica ou não", async ({ page, browser }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto(`/admin/pacientes/${cenario.antoniaId}`);
    await page.getByRole("button", { name: "Gerar novo código" }).click();
    await expect(page.getByRole("status")).toContainText("Anote agora");
    const certo = await codigoDoAviso(page);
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
    const secao = page.getByRole("region", { name: "Código de entrada" });
    await expect(secao).toContainText("Nenhum código ativo");

    await secao.getByRole("button", { name: "Gerar novo código" }).click();

    await expect(secao.getByRole("status")).toContainText("Anote agora");
    expect(await codigoDoAviso(page)).toHaveLength(6);
    await expect(secao).toContainText("Há um código ativo, válido até");
    await esperarSemViolacoesDeAcessibilidade(page);
  });

  test("agenda dois pacientes no mesmo horário e sala do profissional", async ({ page }) => {
    const dia = diaDaqui(2);
    await entrarComoEquipe(page, "admin@teste.local");
    await agendar(page, { paciente: "Antônia Pereira", profissional: "Ana Souza", dia, hora: "14:00", sala: "Sala 1" });
    await agendar(page, { paciente: "José Silva", profissional: "Ana Souza", dia, hora: "14:00", sala: "Sala 1" });

    await expect(linhaDe(page, "Antônia Pereira")).toContainText("14h");
    await expect(linhaDe(page, "Antônia Pereira")).toContainText("Agendada");
    await expect(linhaDe(page, "José Silva")).toContainText("14h");
  });

  test("avisa que o horário está cheio ao passar do limite das configurações", async ({ page }) => {
    const dia = diaDaqui(2);
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/configuracoes");
    await page.getByLabel("Pacientes por horário, para cada profissional").fill("1");
    await page.getByRole("button", { name: "Salvar configurações" }).click();
    await expect(page.getByRole("status")).toContainText("Configurações salvas");
    await agendar(page, { paciente: "Antônia Pereira", profissional: "Ana Souza", dia, hora: "14:00" });

    await preencherConsulta(page, { paciente: "José Silva", profissional: "Ana Souza", dia, hora: "14:20" });
    await page.getByRole("button", { name: "Agendar" }).click();

    await expect(alertaDoFormulario(page)).toContainText("Conflito de horário, nada foi gravado");
    await expect(alertaDoFormulario(page)).toContainText("o profissional já está com o horário cheio");
  });

  test("troca o dia pela lista da semana, com (hoje) no dia atual", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await page.goto("/admin/agenda");
    const seletor = page.getByRole("navigation", { name: "Período da agenda" }).locator("details");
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
    await preencherConsulta(page, { paciente: "Antônia Pereira", profissional: "Ana Souza", dia, hora: "10:00" });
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

  test("remarca e depois cancela, com confirmação em página própria", async ({ page }) => {
    const dia = diaDaqui(2);
    const novoDia = diaDaqui(3);
    await entrarComoEquipe(page, "admin@teste.local");
    await agendar(page, { paciente: "Antônia Pereira", profissional: "Ana Souza", dia, hora: "14:00" });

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
    await agendar(page, { paciente: "Antônia Pereira", profissional: "Ana Souza", dia: diaDaqui(2), hora: "14:00" });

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

  test("telas principais do admin passam no axe", async ({ page }) => {
    await entrarComoEquipe(page, "admin@teste.local");
    await agendar(page, {
      paciente: "Antônia Pereira",
      profissional: "Ana Souza",
      dia: diaDaqui(2),
      hora: "14:00",
    });
    await esperarSemViolacoesDeAcessibilidade(page);
    await esperarSemRolagemLateral(page);
    await esperarTabelasSemRolagem(page);

    const rotas = [
      "/admin/agenda/nova",
      "/admin/pacientes",
      `/admin/pacientes/${cenario.antoniaId}`,
      "/admin/profissionais",
      "/admin/salas",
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

test.describe("profissional", () => {
  test("vê só a própria agenda e marca a consulta como realizada", async ({ page }) => {
    const ontem = diaDaqui(-1);
    await entrarComoEquipe(page, "admin@teste.local");
    await agendar(page, { paciente: "Antônia Pereira", profissional: "Ana Souza", dia: ontem, hora: "09:00" });
    await agendar(page, { paciente: "José Silva", profissional: "Bruno Lima", dia: ontem, hora: "09:00" });
    await page.getByRole("button", { name: "Sair" }).click();

    await entrarComoEquipe(page, "ana@teste.local");
    await page.goto(`/profissional/agenda?dia=${ontem}`);

    await expect(linhaDe(page, "Antônia Pereira")).toBeVisible();
    await expect(linhaDe(page, "José Silva")).toHaveCount(0);

    await page.getByRole("button", { name: /Realizada.*Antônia Pereira/ }).click();
    await expect(linhaDe(page, "Antônia Pereira")).toContainText("Realizada");
    await esperarSemViolacoesDeAcessibilidade(page);
  });
});

test.describe("autorização entre perfis", () => {
  test("paciente não abre o painel da equipe", async ({ page }) => {
    await entrarComoPaciente(page, "62 90000-0002");

    for (const rota of ["/admin/agenda", "/admin/pacientes", "/profissional/agenda"]) {
      // Sem sessão de equipe, o pedido vai para a entrada da equipe, que devolve o paciente ao Início.
      await page.goto(rota);
      await expect(page).toHaveURL(/\/inicio$/);
      await expect(page.getByText("painel da equipe")).toHaveCount(0);
    }
  });

  test("profissional não abre as telas do admin", async ({ page }) => {
    await entrarComoEquipe(page, "ana@teste.local");

    for (const rota of ["/admin/agenda", "/admin/pacientes", "/admin/configuracoes", "/admin/agenda/nova"]) {
      await page.goto(rota);
      await expect(page).toHaveURL(/\/profissional\/agenda/);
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
