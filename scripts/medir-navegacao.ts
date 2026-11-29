// Mede quanto cada troca de página leva, do clique até o título (h1) da página nova aparecer.
// Aponte para um build de produção local (pnpm build && pnpm start) com SEED_DEMO="true" no seed.
// Uso: pnpm exec tsx scripts/medir-navegacao.ts   (MEDIR_URL e MEDIR_TELEFONE são opcionais)
// Efeitos: cada execução emite um código novo para MEDIR_TELEFONE no banco do .env, e o login da equipe
// de cada execução conta no limite de tentativas do login da equipe (algumas execuções seguidas travam o login local).
import { chromium, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { config } from "dotenv";
import { z } from "zod";

config({ quiet: true });

const RODADAS = 3;
const TIMEOUT_MS = 30_000;
const URL_BASE = process.env.MEDIR_URL ?? "http://localhost:3000";
const TELEFONE = process.env.MEDIR_TELEFONE ?? "+5562900000002";

const ambiente = z
  .object({ SEED_ADMIN_EMAIL: z.string().min(1), SEED_ADMIN_PASSWORD: z.string().min(1) })
  .parse(process.env);

type Medida = { transicao: string; ate_o_h1_ms: number; ate_o_esqueleto_ms: number | null };

/** Clica por dentro da página, para o cronômetro começar no clique e não na ida e volta do Playwright. */
async function medirClique(page: Page, transicao: string, link: Locator): Promise<Medida> {
  await link.evaluate((elemento) => {
    if (!(elemento instanceof HTMLElement)) throw new Error("O alvo não é clicável");
    const raiz = document.documentElement;
    delete raiz.dataset.medidaH1;
    delete raiz.dataset.medidaEsqueleto;
    const h1Antes = document.querySelector("h1")?.textContent ?? "";
    const inicio = performance.now();
    const observador = new MutationObserver(() => {
      const decorrido = String(performance.now() - inicio);
      const carregando = document.querySelector('[role="status"]')?.textContent?.includes("Carregando");
      if (carregando && raiz.dataset.medidaEsqueleto === undefined) raiz.dataset.medidaEsqueleto = decorrido;
      const h1 = document.querySelector("h1")?.textContent;
      if (!h1 || h1 === h1Antes) return;
      raiz.dataset.medidaH1 = decorrido;
      observador.disconnect();
    });
    observador.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
    elemento.click();
  });
  await page.waitForFunction(() => document.documentElement.dataset.medidaH1 !== undefined, undefined, {
    timeout: TIMEOUT_MS,
  });
  const lidas = await page.evaluate(() => ({
    h1: document.documentElement.dataset.medidaH1,
    esqueleto: document.documentElement.dataset.medidaEsqueleto,
  }));
  return {
    transicao,
    ate_o_h1_ms: Number(lidas.h1),
    ate_o_esqueleto_ms: lidas.esqueleto === undefined ? null : Number(lidas.esqueleto),
  };
}

const irPara = (page: Page, nome: string): Locator =>
  page.getByRole("navigation").getByRole("link", { name: nome, exact: true });

async function entrarComoEquipe(contexto: BrowserContext): Promise<void> {
  const page = await contexto.newPage();
  await page.goto(`${URL_BASE}/equipe/entrar`);
  await page.getByLabel("E-mail").fill(ambiente.SEED_ADMIN_EMAIL);
  await page.getByLabel("Senha").fill(ambiente.SEED_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("heading", { level: 1, name: "Agenda" }).waitFor({ timeout: TIMEOUT_MS });
  await page.close();
}

/** Cada rodada abre uma página nova na mesma sessão, para o cache de rotas do navegador começar vazio. */
async function medirEquipe(contexto: BrowserContext): Promise<Medida[]> {
  const page = await contexto.newPage();
  page.setDefaultTimeout(TIMEOUT_MS);
  await page.goto(`${URL_BASE}/admin/agenda`);
  await page.getByRole("heading", { level: 1, name: "Agenda" }).waitFor();

  const medidas: Medida[] = [];
  medidas.push(await medirClique(page, "agenda → pacientes", irPara(page, "Pacientes")));
  medidas.push(await medirClique(page, "pacientes → ficha", page.locator("table a").first()));
  // A ficha não tem link para agendar: o caminho do dia a dia é voltar à agenda e escolher "Nova consulta".
  await medirClique(page, "ficha → agenda", irPara(page, "Agenda"));
  medidas.push(await medirClique(page, "agenda → nova consulta (a ficha não tem link)", page.getByRole("link", { name: "Nova consulta" })));
  medidas.push(await medirClique(page, "nova consulta → configurações", irPara(page, "Configurações")));
  await page.close();
  return medidas;
}

async function codigoDeEntrada(telefone: string): Promise<string> {
  // Importação tardia: o cliente do banco só carrega depois do .env.
  const { db } = await import("../src/lib/db");
  const { issueClinicCode } = await import("../src/features/auth/otp");
  const { code } = await db.$transaction((tx) => issueClinicCode(tx, { phone: telefone }));
  await db.$disconnect();
  return code;
}

async function entrarComoPaciente(contexto: BrowserContext): Promise<void> {
  const codigo = await codigoDeEntrada(TELEFONE);
  const page = await contexto.newPage();
  await page.goto(`${URL_BASE}/entrar`);
  await page.getByLabel("Número do celular com DDD").fill(TELEFONE.replace(/^\+55/, ""));
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Código de 6 números").fill(codigo);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.waitForURL("**/inicio", { timeout: TIMEOUT_MS });
  await page.close();
}

async function medirPaciente(contexto: BrowserContext): Promise<Medida[]> {
  const page = await contexto.newPage();
  page.setDefaultTimeout(TIMEOUT_MS);
  await page.goto(`${URL_BASE}/inicio`);
  await page.getByRole("heading", { level: 1 }).waitFor();

  const medidas = [
    await medirClique(page, "início → consultas (paciente)", irPara(page, "Minhas consultas")),
    await medirClique(page, "consultas → histórico (paciente)", irPara(page, "Histórico")),
    await medirClique(page, "histórico → falar (paciente)", irPara(page, "Falar com a clínica")),
  ];
  await page.close();
  return medidas;
}

const mediana = (valores: number[]): number => {
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 === 1 ? ordenados[meio] : (ordenados[meio - 1] + ordenados[meio]) / 2;
};

function imprimir(medidas: Medida[]): void {
  const transicoes = [...new Set(medidas.map((m) => m.transicao))];
  const linhas = transicoes.map((transicao) => {
    const dela = medidas.filter((m) => m.transicao === transicao);
    const h1 = dela.map((m) => m.ate_o_h1_ms);
    const esqueletos = dela.flatMap((m) => (m.ate_o_esqueleto_ms === null ? [] : [m.ate_o_esqueleto_ms]));
    return {
      transicao,
      "h1 mediana": Math.round(mediana(h1)),
      "h1 máx": Math.round(Math.max(...h1)),
      "esqueleto mediana": esqueletos.length > 0 ? Math.round(mediana(esqueletos)) : "-",
      "h1 por rodada": h1.map(Math.round).join(" / "),
    };
  });
  console.table(linhas);
}

async function main(): Promise<void> {
  const navegador = await chromium.launch();
  const equipe = await navegador.newContext({ locale: "pt-BR", viewport: { width: 1280, height: 800 } });
  const paciente = await navegador.newContext({ locale: "pt-BR", viewport: { width: 360, height: 740 } });
  try {
    await entrarComoEquipe(equipe);
    await entrarComoPaciente(paciente);
    const medidas: Medida[] = [];
    for (let rodada = 1; rodada <= RODADAS; rodada++) {
      medidas.push(...(await medirEquipe(equipe)), ...(await medirPaciente(paciente)));
    }
    imprimir(medidas);
  } finally {
    await navegador.close();
  }
}

main().catch((erro: unknown) => {
  console.error(erro);
  process.exit(1);
});
