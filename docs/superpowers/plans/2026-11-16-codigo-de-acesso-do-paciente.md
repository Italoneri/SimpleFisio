# Código de acesso do paciente — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O admin gera, no cadastro e na página do paciente, um código de entrada de 6 números que vale 24 h e que o paciente digita na tela de código já existente.

**Architecture:** O código da clínica é um `OtpChallenge` com `origin = CLINICA`. `requestOtp` só derruba desafios de origem `SMS`; `verifyOtp` confere contra o desafio ativo mais recente de cada origem. A emissão roda na transação do cadastro, junto com a auditoria. O código volta ao admin dentro do `aviso` do formulário, uma única vez.

**Tech Stack:** Next.js 16 (App Router, Server Actions), Prisma 7 + Postgres, Zod, Vitest (integração com banco `simplefisio_test`), Playwright. Gerenciador: pnpm.

**Spec:** `docs/superpowers/specs/2026-11-16-codigo-de-acesso-do-paciente-design.md`

## Global Constraints

- Código: 6 números, uso único, validade de **24 horas**.
- Só o hash (HMAC já usado em `hashDoCodigo`) é gravado. O código nunca vai para log, auditoria ou banco.
- Só `ADMIN` gera código.
- Pedir código por SMS não derruba o código da clínica.
- Limite de 5 tentativas por código (`OTP_MAX_TENTATIVAS`).
- A tela de entrada não pode revelar se um número é de paciente.
- Paciente inativo ou anonimizado não recebe código.
- Textos de tela em português simples, no tom dos que já existem. Código e commits em inglês/pt conforme o arquivo vizinho; commits no formato `type: descricao` em minúsculas.
- Antes de mexer em página ou Server Action, ler o guia correspondente em `node_modules/next/dist/docs/` (AGENTS.md).
- Testes: nomes em 3ª pessoa, sem "should"; arquivo ao lado do código.

## Review Focus

1. Código da clínica e código de SMS ativos ao mesmo tempo: entrar com o de SMS não consome o da clínica; palpite errado conta tentativa nos dois. (Task 1)
2. Celular do paciente alterado com código ativo: o código do número antigo deixa de valer. (Task 2)
3. Casal no mesmo celular: gerar código para um invalida o do outro, e as duas páginas mostram o mesmo estado; a tela diz que o código vale para o celular. (Task 2 e 3)
4. Limite exato da validade: vale em 23h59, vence em 24h00; a hora aparece no fuso da clínica (`TZ` de `src/lib/datas.ts`). (Task 1 e 3)
5. Paciente inativo: gerar código é recusado com mensagem clara, sem criar desafio nem auditoria. (Task 2)

---

### Task 1: Origem do desafio e emissão do código da clínica

**Files:**
- Modify: `prisma/schema.prisma` (model `OtpChallenge`)
- Create: migration via `pnpm db:migrate --name otp_origin`
- Modify: `src/features/auth/otp.ts`
- Test: `src/features/auth/otp.int.test.ts`

**Interfaces:**
- Produces:
  - `enum OtpOrigin { SMS CLINICA }`; coluna `OtpChallenge.origin OtpOrigin @default(SMS)`; índice passa a `@@index([phone, origin, createdAt])`.
  - `export const CODIGO_CLINICA_VALIDADE_HORAS = 24`
  - `export type CodigoEmitido = { code: string; expiresAt: Date }`
  - `export async function issueClinicCode(tx: Tx, input: { phone: string; agora?: Date; gerarCodigo?: () => string }): Promise<CodigoEmitido>` — marca como consumidos os desafios `CLINICA` não consumidos do telefone e cria um novo.
  - `export async function invalidateClinicCodes(tx: Tx, phone: string, agora?: Date): Promise<void>`
  - `export async function clinicCodeStatus(phone: string, agora?: Date): Promise<{ expiresAt: Date } | null>` — desafio `CLINICA` não consumido, não vencido e com `attempts < OTP_MAX_TENTATIVAS`.
  - `Tx` vem de `@/lib/db`.

- [ ] **Step 1: Schema e migration.** Acrescentar o enum, a coluna e o índice. Rodar `pnpm db:migrate --name otp_origin` e `pnpm db:test:prepare`. Esperado: migration criada, `prisma generate` sem erro.

- [ ] **Step 2: Escrever os testes que falham** em `otp.int.test.ts`, num `describe("código da clínica")`. Auxiliar local: `const emitir = (agora = AGORA, codigo = "246810") => db.$transaction((tx) => issueClinicCode(tx, { phone: TELEFONE, agora, gerarCodigo: () => codigo }))`.

```ts
it("aceita o código da clínica dentro de 24 horas", async () => {
  await emitir();
  const quase = somarMinutos(AGORA, 24 * 60 - 1);
  expect(await verifyOtp({ phone: TELEFONE, code: "246810" }, { agora: quase })).toMatchObject({ status: "ok" });
});

it("recusa o código da clínica ao completar 24 horas", async () => {
  await emitir();
  const limite = somarMinutos(AGORA, 24 * 60);
  expect(await verifyOtp({ phone: TELEFONE, code: "246810" }, { agora: limite })).toEqual({ status: "expired" });
});

it("mantém o código da clínica quando o paciente pede código por SMS", async () => {
  await emitir();
  await pedir();
  expect(await verifyOtp({ phone: TELEFONE, code: "246810" }, { agora: AGORA })).toMatchObject({ status: "ok" });
});

it("não consome o código da clínica quando a entrada é pelo SMS", async () => {
  await emitir();
  await requestOtp({ phone: TELEFONE, ip: IP }, { sms, agora: AGORA, gerarCodigo: () => "135790" });
  await verifyOtp({ phone: TELEFONE, code: "135790" }, { agora: AGORA });
  expect(await verifyOtp({ phone: TELEFONE, code: "246810" }, { agora: AGORA })).toMatchObject({ status: "ok" });
});

it("não aceita o código da clínica duas vezes", async () => {
  await emitir();
  await verifyOtp({ phone: TELEFONE, code: "246810" }, { agora: AGORA });
  expect(await verifyOtp({ phone: TELEFONE, code: "246810" }, { agora: AGORA })).toEqual({ status: "expired" });
});

it("invalida o código anterior da clínica ao emitir outro", async () => {
  await emitir(AGORA, "246810");
  await emitir(somarMinutos(AGORA, 1), "975310");
  expect(await verifyOtp({ phone: TELEFONE, code: "246810" }, { agora: AGORA })).toMatchObject({ status: "invalid" });
  expect(await verifyOtp({ phone: TELEFONE, code: "975310" }, { agora: AGORA })).toMatchObject({ status: "ok" });
});

it("bloqueia o código da clínica depois de 5 erros", async () => {
  await emitir();
  for (let i = 0; i < 5; i += 1) await verifyOtp({ phone: TELEFONE, code: "000000" }, { agora: AGORA });
  expect(await verifyOtp({ phone: TELEFONE, code: "246810" }, { agora: AGORA })).toEqual({ status: "locked" });
  expect(await clinicCodeStatus(TELEFONE, AGORA)).toBeNull();
});

it("guarda só o hash e marca a origem", async () => {
  await emitir();
  const desafio = await db.otpChallenge.findFirstOrThrow();
  expect(desafio.origin).toBe("CLINICA");
  expect(desafio.codeHash).not.toContain("246810");
});

it("informa até quando o código ativo vale", async () => {
  const { expiresAt } = await emitir();
  expect(expiresAt).toEqual(somarMinutos(AGORA, 24 * 60));
  expect(await clinicCodeStatus(TELEFONE, AGORA)).toEqual({ expiresAt });
  expect(await clinicCodeStatus(TELEFONE, expiresAt)).toBeNull();
});
```

- [ ] **Step 3: Rodar** `pnpm test src/features/auth/otp.int.test.ts`. Esperado: os novos falham (função não existe); os antigos passam.

- [ ] **Step 4: Implementar em `otp.ts`.**
  - `requestOtp`: o `updateMany` que consome desafios antigos ganha `origin: "SMS"`.
  - `issueClinicCode`, `invalidateClinicCodes`, `clinicCodeStatus` conforme Interfaces; reusar `gerarCodigoAleatorio` e `hashDoCodigo`.
  - `verifyOtp`: candidatos = o desafio não consumido e não vencido mais recente de cada origem (no máximo dois). Sem candidatos → `expired`. Incremento condicional de `attempts` em todos os candidatos abaixo do limite, numa só `updateMany`; `count === 0` → `locked`. Comparar o hash só com os candidatos que estavam abaixo do limite; se um bate, consumir esse (e só esse) e seguir como hoje. Se nenhum bate, `attemptsLeft` é o maior saldo entre os candidatos; saldo 0 → `locked`. Manter o comentário sobre concorrência e as funções abaixo de 20 linhas (extrair `desafiosAtivos` e `contarTentativa`).

- [ ] **Step 5: Rodar** `pnpm test src/features/auth` e `pnpm typecheck`. Esperado: tudo passa, inclusive os testes antigos de OTP sem alteração.

- [ ] **Step 6: Commit** `feat: add clinic-issued otp challenges`.

---

### Task 2: Emissão no cadastro, regeneração e auditoria

**Files:**
- Modify: `src/features/pacientes/cadastro.ts`
- Modify: `src/features/auditoria/consulta.ts` (`ROTULO_DA_ACAO`)
- Test (create): `src/features/pacientes/cadastro.int.test.ts`

**Interfaces:**
- Consumes: `issueClinicCode`, `invalidateClinicCodes`, `CodigoEmitido` (Task 1); `registrarAuditoria`; `Ator` de `@/features/agenda/consultas`.
- Produces:
  - `criarPaciente(actor, dados): Promise<Result<{ id: string; codigo: CodigoEmitido }, ErroDeCadastro>>`
  - `export type ErroDeCodigo = "proibido" | "nao_encontrado" | "inativo"`
  - `export async function gerarCodigoDeAcesso(actor: Ator, patientId: string, deps?: { agora?: Date }): Promise<Result<CodigoEmitido, ErroDeCodigo>>`
  - Ação de auditoria `"paciente.gerar_codigo"`, `entityType: "Patient"`, `details: { telefone: maskPhoneForLog(phone), validoAte: expiresAt.toISOString() }`. Rótulo: `"Gerou código de entrada"`.

- [ ] **Step 1: Escrever os testes que falham.** `beforeEach`: `resetDb()`, `criarConfiguracoes()`, `admin = { userId: (await criarAdmin()).id, role: "ADMIN" }` (conferir o formato de `Ator`).

```ts
it("cadastra o paciente e devolve um código que entra", async () => {
  const r = await criarPaciente(admin, { name: "Maria das Dores", phone: TELEFONE });
  if (!r.ok) throw new Error("esperava ok");
  expect(r.value.codigo.code).toMatch(/^\d{6}$/);
  expect(await verifyOtp({ phone: TELEFONE, code: r.value.codigo.code })).toMatchObject({ status: "ok" });
});

it("registra a geração na auditoria sem o código", async () => {
  const r = await criarPaciente(admin, { name: "Maria das Dores", phone: TELEFONE });
  if (!r.ok) throw new Error("esperava ok");
  const registros = await db.auditLog.findMany({ where: { action: "paciente.gerar_codigo" } });
  expect(registros).toHaveLength(1);
  expect(JSON.stringify(registros)).not.toContain(r.value.codigo.code);
  expect(JSON.stringify(registros)).not.toContain(TELEFONE);
});

it("gera um novo código e invalida o anterior", async () => { /* criarPaciente → gerarCodigoDeAcesso; antigo → invalid (se diferente), novo → ok; 2 registros de auditoria */ });

it("gera código que vale para o casal no mesmo celular", async () => { /* dois pacientes, gerar para o segundo → verifyOtp devolve 2 patients */ });

it.each([
  ["profissional", "proibido"],
  ["paciente inexistente", "nao_encontrado"],
  ["paciente anonimizado", "nao_encontrado"],
  ["paciente inativo", "inativo"],
])("recusa gerar código para %s", async (caso, erro) => { /* resultado err(erro); nenhum OtpChallenge novo nem auditoria nova */ });

it("derruba o código do número antigo quando o celular muda", async () => {
  /* criarPaciente(TELEFONE) → atualizarPaciente(novo número) → clinicCodeStatus(TELEFONE) é null */
});
```

- [ ] **Step 2: Rodar** `pnpm test src/features/pacientes/cadastro.int.test.ts`. Esperado: falham.

- [ ] **Step 3: Implementar em `cadastro.ts`.**
  - Função interna `emitirCodigo(tx, actor, paciente: { id: string; phone: string }, agora?)`: `issueClinicCode` + `registrarAuditoria`. Usada por `criarPaciente` (na mesma transação do `patient.create`) e por `gerarCodigoDeAcesso`.
  - `gerarCodigoDeAcesso`: guardas em ordem — papel, paciente existe e não anonimizado e com telefone, `active`.
  - `atualizarPaciente`: quando `telefoneMudou` e havia telefone antigo, `invalidateClinicCodes(tx, atual.phone)` na transação.
  - Acrescentar o rótulo em `ROTULO_DA_ACAO`.

- [ ] **Step 4: Rodar** `pnpm test src/features/pacientes` e `pnpm typecheck`. Esperado: passa. (`criarPacienteAction` ainda compila: só lê `resultado.ok`.)

- [ ] **Step 5: Commit** `feat: issue patient access code on registration`.

---

### Task 3: Telas do admin, texto da tela do código e e2e

**Files:**
- Modify: `src/features/pacientes/actions.ts`
- Modify: `src/app/(equipe)/admin/pacientes/page.tsx`
- Modify: `src/app/(equipe)/admin/pacientes/[id]/page.tsx`
- Modify: `src/app/(paciente)/entrar/codigo/page.tsx`
- Test: `e2e/admin.spec.ts`

**Interfaces:**
- Consumes: `criarPaciente`, `gerarCodigoDeAcesso`, `ErroDeCodigo` (Task 2); `clinicCodeStatus` (Task 1); `FormularioDeAcao`; formatadores de `src/lib/datas.ts`.
- Produces: `export async function gerarCodigoAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario>` (campo oculto `id`).

- [ ] **Step 1: Escrever o e2e que falha** em `e2e/admin.spec.ts`:

```ts
test("cadastra paciente, recebe o código de entrada e o paciente entra com ele", async ({ page, browser }) => {
  // entrarComoEquipe → /admin/pacientes → preencher nome "Paciente Novo" e celular (62) 90000-0777 → Cadastrar
  const aviso = alertaDoFormulario(page);
  await expect(aviso).toContainText("Código de entrada");
  const codigo = (/(\d{3})\s?(\d{3})/.exec((await aviso.textContent()) ?? "") ?? []).slice(1).join("");
  expect(codigo).toHaveLength(6);

  const paciente = await (await browser.newContext()).newPage();
  // /entrar → digitar (62) 90000-0777 → na tela do código digitar `codigo` → Entrar
  await expect(paciente).toHaveURL(/\/inicio$/);
});

test("gera novo código na página do paciente e mostra a validade", async ({ page }) => {
  // abrir um paciente do cenário → seção "Código de entrada" mostra "Nenhum código ativo"
  // clicar "Gerar novo código" → aviso com "Código de entrada" → após recarregar, seção mostra "válido até"
});
```

Incluir a página do paciente na verificação de axe já existente ("telas principais do admin passam no axe") se ela ainda não estiver lá.

- [ ] **Step 2: Rodar** `pnpm test:e2e e2e/admin.spec.ts`. Esperado: os dois novos falham.

- [ ] **Step 3: Actions.**
  - `criarPacienteAction`: aviso passa a ser
    `` `${nome} foi cadastrado(a). Código de entrada: ${codigo}. Vale até ${validade}. Anote agora: ele não aparece de novo.` ``
  - `gerarCodigoAction`: `requireStaff(["ADMIN"])`, `lerId`, chama `gerarCodigoDeAcesso`, `revalidatePath` da página do paciente. Sucesso:
    `` `Código de entrada: ${codigo}. Vale até ${validade}. Anote agora: ele não aparece de novo.` ``
    Erros por mapa `Record<ErroDeCodigo, string>`: `proibido` → "Você não tem permissão para gerar código."; `nao_encontrado` → `NAO_ENCONTRADO`; `inativo` → "Este paciente está inativo e não pode receber código."
  - `codigo` exibido como `123 456` (um espaço no meio). `validade` no formato dia/mês e hora no fuso da clínica, montado com os formatadores existentes de `src/lib/datas.ts` (uma função local `formatarValidade(expiresAt: Date): string` em `actions.ts`, reutilizada pela página via export de um módulo não-"use server" se a página precisar — nesse caso colocá-la em `cadastro.ts`).

- [ ] **Step 4: Páginas.**
  - `/admin/pacientes`: trocar o parágrafo do cadastro por "Guardamos apenas o nome e o celular. Ao cadastrar, aparece um código de entrada para passar ao paciente."
  - `/admin/pacientes/[id]`: nova `<section aria-labelledby="codigo">` entre "Dados do paciente" e "Privacidade", título "Código de entrada". Texto: "O paciente digita o celular no aplicativo e depois este código. O código vale por 24 horas, só uma vez, para este celular." Estado vindo de `clinicCodeStatus(paciente.phone)`: "Há um código ativo, válido até {validade}." ou "Nenhum código ativo." Abaixo, `FormularioDeAcao` com `gerarCodigoAction`, `rotuloDoBotao="Gerar novo código"`, `rotuloEnviando="Gerando…"`, `variante="secundario"`, campo oculto `id`. Se `!paciente.active`, mostrar só "Paciente inativo não recebe código." sem o formulário.
  - `/entrar/codigo`: acrescentar um parágrafo depois do telefone: "Se a clínica passou um código para você, digite esse código." (não muda conforme o número).

- [ ] **Step 5: Rodar** `pnpm test:e2e e2e/admin.spec.ts e2e/entrada.spec.ts`, `pnpm test`, `pnpm typecheck`, `pnpm lint`. Esperado: tudo passa.

- [ ] **Step 6: Atualizar o README** na parte "Paciente" do login local: dizer que o admin gera o código em `/admin/pacientes`. Commit `feat: show patient access code in admin panel`.
