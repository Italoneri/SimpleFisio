import { exec } from "node:child_process";
import { promisify } from "node:util";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";
export const SENHA_EQUIPE = "senha-de-teste-123";

export type Cenario = {
  adminId: string;
  mariaId: string;
  joseId: string;
  antoniaId: string;
  /** Início (ISO) da próxima consulta da Antônia; só existe com `comConsultas`. */
  proximaDaAntonia: string | null;
  /** Consulta de ontem à tarde que a Antônia e a responsável Ana podem avaliar; só existe com `comAvaliacao`. */
  avaliacaoDaAntonia: string | null;
  /** Suspensão com um paciente em cada situação do aviso; só existe com `comSuspensao`. */
  suspensaoId: string | null;
};

const executarComando = promisify(exec);

/** Esvazia o banco de testes e cria o cenário básico (ver e2e/cenario.ts). */
type OpcoesDoCenario = { comConsultas?: boolean; comLembretesDaMaria?: boolean; comSuspensao?: boolean; comAvaliacao?: boolean };

export async function prepararBanco(opcoes: OpcoesDoCenario = {}): Promise<Cenario> {
  const bandeiras = [
    opcoes.comConsultas ? "--consultas" : "",
    opcoes.comLembretesDaMaria ? "--lembretes" : "",
    opcoes.comSuspensao ? "--suspensao" : "",
    opcoes.comAvaliacao ? "--avaliacao" : "",
  ];
  const comando = `pnpm exec tsx e2e/cenario.ts ${bandeiras.join(" ")}`.trim();
  const { stdout } = await executarComando(comando);
  const ultimaLinha = stdout.trim().split(/\r?\n/).at(-1) ?? "";
  return JSON.parse(ultimaLinha) as Cenario;
}

/** "62 90000-0002" → "+5562900000002". */
const emE164 = (telefoneDigitado: string): string => `+55${telefoneDigitado.replace(/\D/g, "").slice(-11)}`;

/** Gera um código da clínica para o celular, como o admin faria (ver e2e/codigo.ts). */
export async function codigoDaClinica(telefoneDigitado: string): Promise<string> {
  const { stdout } = await executarComando(`pnpm exec tsx e2e/codigo.ts ${emE164(telefoneDigitado)}`);
  const codigo = stdout.trim().split(/\r?\n/).at(-1) ?? "";
  if (!/^\d{6}$/.test(codigo)) throw new Error("Nenhum código gerado");
  return codigo;
}

/** Digita o celular em /entrar e chega à tela do código. */
export async function informarTelefone(page: Page, telefoneDigitado: string): Promise<void> {
  await page.goto("/entrar");
  await page.getByLabel("Número do celular com DDD").fill(telefoneDigitado);
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("heading", { name: "Digite o código" })).toBeVisible();
}

export async function entrarComoPaciente(page: Page, telefoneDigitado: string, nome?: string): Promise<void> {
  const codigo = await codigoDaClinica(telefoneDigitado);
  await informarTelefone(page, telefoneDigitado);
  await page.getByLabel("Código de 6 números").fill(codigo);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  if (nome) await page.getByRole("button", { name: nome }).click();
  await page.waitForURL("**/inicio");
}

export async function entrarComoEquipe(page: Page, email: string): Promise<void> {
  await page.goto("/equipe/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(SENHA_EQUIPE);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/admin\//);
}

/** Verifica WCAG 2.2 A e AA com o axe na página atual. */
export async function esperarSemViolacoesDeAcessibilidade(page: Page): Promise<void> {
  // Depois de navegar no cliente, a URL muda antes de o Next aplicar o <title> da nova rota.
  await expect(page).toHaveTitle(/\S/);
  const resultado = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  const resumo = resultado.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length})`);
  expect(resumo).toEqual([]);
}

const ALTURA_MINIMA_DO_BOTAO = 56;

/** Todo botão e link com cara de botão precisa ter pelo menos 56px de altura (RNF02). */
export async function esperarBotoesGrandes(page: Page): Promise<void> {
  const alturas = await page
    .locator("header, main")
    .locator("button:visible, a.min-h-14:visible")
    .evaluateAll((elementos) => elementos.map((e) => Math.round(e.getBoundingClientRect().height)));
  expect(alturas.filter((altura) => altura < ALTURA_MINIMA_DO_BOTAO)).toEqual([]);
}

/** Mensagem de erro do formulário (o Next também tem um elemento com role="alert", usado para anunciar a rota). */
export function alertaDoFormulario(page: Page): Locator {
  return page.locator("p[role=alert]");
}

/** Dia do calendário de São Paulo, daqui a N dias (AAAA-MM-DD). */
export function diaDaqui(dias: number): string {
  const alvo = new Date(Date.now() + dias * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(alvo);
}

/** A página não pode ficar mais larga que a tela (rolagem lateral da página inteira). */
export async function esperarSemRolagemLateral(page: Page): Promise<void> {
  const [larguraDoConteudo, larguraDaTela] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    document.documentElement.clientWidth,
  ]);
  expect(larguraDoConteudo).toBeLessThanOrEqual(larguraDaTela);
}

/** No celular, as tabelas da equipe viram cartões: nenhuma pode ficar mais larga que a área onde está. */
export async function esperarTabelasSemRolagem(page: Page): Promise<void> {
  const sobras = await page
    .locator("table")
    .evaluateAll((tabelas) => tabelas.map((t) => t.scrollWidth - (t.parentElement?.clientWidth ?? 0)));
  expect(sobras.filter((sobra) => sobra > 0)).toEqual([]);
}
