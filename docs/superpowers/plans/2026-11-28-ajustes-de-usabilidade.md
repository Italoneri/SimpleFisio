# Ajustes de usabilidade do painel da equipe: plano de implementação

> **Para agentes:** use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans e siga tarefa por tarefa. Passos com checkbox (`- [ ]`).

**Objetivo:** aplicar as decisões de `docs/superpowers/specs/2026-11-28-ajustes-de-usabilidade-design.md`: cadastro de paciente em página própria, busca enquanto digita e sem acento, dois códigos de entrada (paciente e responsáveis), escolha do paciente por combobox em "Nova consulta" e estados de carregamento com correção dos gargalos medidos.

**Arquitetura:** mesmo desenho de hoje (Next 16 App Router, Server Actions, Prisma 7 + Postgres, regras em `src/features/*` com `Result`, borda HTTP em `src/features/auth/http.ts`). A busca no servidor usa a extensão `unaccent` via `$queryRaw` parametrizado; a do cliente, uma função pura (`src/lib/busca.ts`) que serve à lista e ao combobox. Os dois códigos reusam `OtpChallenge` sem mudar o schema: o código dos responsáveis é sorteado uma vez e gravado com hash para cada celular. Cada tarefa é **uma etapa do spec e um commit**.

**Tecnologia:** Next 16.4, React 19.3, Prisma 7.10 (`@prisma/adapter-pg`), Zod 4, Vitest 5 (ambiente `node`, só `src/**/*.test.ts`, integração em `simplefisio_test`), Playwright + axe. Sem dependência nova.

**Spec:** `docs/superpowers/specs/2026-11-28-ajustes-de-usabilidade-design.md` (vale sobre o README, `docs/requisitos.md` e os specs de 2026-11-16 e 2026-11-27).

## Restrições globais

- Antes de escrever código de Next, ler o guia em `node_modules/next/dist/docs/01-app/03-api-reference/`: `04-functions/use-router.md` (`router.replace(href, { scroll: false })`), `03-file-conventions/loading.md`, `../02-guides/prefetching.md`, `01-directives/use-cache.md`.
- Branch `feat/ajustes-usabilidade`, criada a partir de `feat/ajustes-clinica` (este plano é o primeiro commit dela). Um commit por tarefa, em inglês, `type: descricao em minuscula`, com as mensagens da tabela da seção 8 do spec. Sem push, merge nem PR.
- Fim de cada tarefa: `pnpm lint && pnpm typecheck && pnpm test`. Depois de migration: `pnpm db:test:prepare`. Tarefas 2 a 6 também: `pnpm test:e2e`. Tarefa 4: rodar `e2e/entrada.spec.ts` inteiro.
- Ambiente local: Docker Desktop aberto → `pnpm db:up` → `pnpm exec prisma migrate status` (pendente? `pnpm db:deploy && pnpm exec prisma generate`) → `pnpm dev`.
- Do paciente: só nome e celular (+ responsáveis). Telefone completo nunca em log/auditoria (`maskPhoneForLog`). Código só como hash. Fuso `America/Sao_Paulo`. Letra grande, uma ação por tela, confirmação em página própria. Tudo em pt-BR simples.
- Não criar coluna com nome normalizado (LGPD). Não mexer em `/admin/auditoria` (seção 7 do spec), só no formato de `details` que a Tarefa 4 muda.
- `issueClinicCode`, `issueSharedClinicCode` e `invalidateClinicCodes` nunca tocam em `Session`.
- Textos de tela e de aviso: exatamente os da seção "Textos" abaixo.

## Foco de revisão

Situações que o spec implica, que nenhum teste "natural" cobre e que mais podem machucar alguém. Cada uma tem teste na tarefa dona:

1. **Recepção deixa o campo "Paciente" com texto digitado, mas sem escolher na lista** → o agendamento é recusado com "Escolha o paciente na lista." (hoje o Zod devolveria a mensagem em inglês do `min(1)`). Teste e2e na Tarefa 5.
2. **Busca com `%`, `_` ou `\` digitados** → tratados como letra, não como curinga: "100%" não lista todo mundo. Teste de integração na Tarefa 1.
3. **Tirar o responsável do meio (linha 2 de 3) antes de cadastrar** → os nomes e celulares das linhas 1 e 3 continuam nas linhas certas, e o cadastro grava exatamente esses dois. Teste e2e na Tarefa 3.
4. **Trocar o celular de um responsável quando há outros dois** → os três recebem o mesmo código novo, o número antigo perde o acesso e as sessões dos outros dois continuam. Teste de integração na Tarefa 4.
5. **Mudar o texto do combobox depois de escolher** → `patientId` limpo; nunca agenda um paciente diferente do nome mostrado. Teste e2e na Tarefa 5.

---

## Decisões que o spec deixou para o plano

- **Depois de cadastrar (seção 2):** a pessoa **fica em `/admin/pacientes/novo`**, com a mensagem dos códigos visível e o formulário **vazio** (de volta a 1 linha de responsável). Redirecionar para a ficha perderia a mensagem, que só existe na resposta da action (o código não pode ir na URL nem num cookie). Para esvaziar, `FormularioDeAcao` ganha a prop `limparAoConcluir`: quando a action devolve `aviso`, os campos remontam (chave nova num wrapper dos `children`), e a mensagem fica, porque está fora desse wrapper.
- **Numeração dos responsáveis:** o parser (`lerResponsaveisDoCadastro`) já ignora linha vazia e linha faltando, mas mantemos 1..N sem buracos: cada linha tem um id estável (chave do React) e o `name` vem do índice. Tirar a linha 2 renumera a 3 para 2 sem perder o que foi digitado.
- **Gerar o código uma vez:** `otp.ts` ganha `issueSharedClinicCode`, para o sorteio continuar privado em `otp.ts`. O spec permitia as duas formas; esta evita exportar `gerarCodigoAleatorio`.
- **`paciente.criar` na auditoria:** `details` fica como está (`telefone` mascarado, `responsaveis`, `codigoValidoAte`): os dois códigos vencem no mesmo instante. Só `paciente.gerar_codigo` muda (Tarefa 4).
- **Limite da busca no servidor:** os ids que casam com a busca vêm com `LIMIT 1000` (`LIMITE_DA_BUSCA`), o mesmo teto de `pacientesParaAgendar`. Fica anotado no README junto com o teto do combobox.
- **`loading.tsx`:** o da equipe fica em `src/app/(equipe)/admin/loading.tsx`, dentro do layout do admin, para a navegação continuar na tela. O do paciente fica em `src/app/(paciente)/loading.tsx`. O grupo não tem layout (cada página monta `CascaPaciente`, e `/entrar` usa outra casca), então o esqueleto não mostra a navegação.
- **Exemplo do e2e:** o cenário não tem "João". O e2e do combobox digita "antonia" e espera "Antônia Pereira". O da busca digita "antonia" e espera que "Maria das Dores Silva" saia da lista.

## Textos (versão final para o dono do projeto revisar)

`{dh}` = `formatDiaEHora(expiresAt)`; `{código}` = `legivel(code)` ("123 456"); `{roteiro}` = `ROTEIRO_DA_RECEPCAO` (sem mudança); `{nome}` = nome do paciente ou do responsável.

**Avisos (em `src/features/pacientes/actions.ts`):**

| Situação | Texto |
|---|---|
| Cadastro com paciente e responsáveis | `{nome} foi cadastrado(a). Código do paciente: {código}. Código dos responsáveis (o mesmo para todos): {código}. Valem até {dh}. Anote agora: eles não aparecem de novo. {roteiro}` |
| Cadastro só com paciente | `{nome} foi cadastrado(a). Código de entrada: {código}. Vale até {dh}. Anote agora: ele não aparece de novo. {roteiro}` (= `avisoDoCodigo` de hoje) |
| Cadastro só com responsáveis | `{nome} foi cadastrado(a). Código dos responsáveis (o mesmo para todos): {código}. Vale até {dh}. Anote agora: ele não aparece de novo. {roteiro}` |
| "Gerar novo código do paciente" | `Código de entrada: {código}. Vale até {dh}. Anote agora: ele não aparece de novo. {roteiro}` (sem mudança) |
| "Gerar novo código dos responsáveis" | `Novo código dos responsáveis: {código}. Vale até {dh}. O código anterior deixou de valer para quem ainda não entrou. Quem já entrou continua conectado. Anote agora: ele não aparece de novo. {roteiro}` (`avisoDoCodigoDosResponsaveis`) |
| Adicionar responsável | `{nome} agora acompanha este paciente. ` + texto da linha acima |
| Trocar o celular de um responsável | `Dados salvos. O número antigo perdeu o acesso. ` + texto da linha "Gerar novo código dos responsáveis" |
| Agendar sem escolher o paciente | `Escolha o paciente na lista.` |

**Telas:**

| Onde | Texto |
|---|---|
| `/admin/pacientes`, botão ao lado do título | `Novo paciente` |
| `/admin/pacientes`, situação da busca (`aria-live`) | `Procurando…` (vazio quando parado) |
| `/admin/pacientes/novo`, título / link | `Novo paciente` / `Voltar para pacientes` |
| `/admin/pacientes/novo`, explicação (a partir da Tarefa 4) | `Guardamos apenas o nome e o celular. O paciente entra no aplicativo com este número. Ao cadastrar, aparecem os códigos de entrada: um do paciente e um dos responsáveis, o mesmo para todos eles.` (na Tarefa 3 o texto de hoje vai como está) |
| Cadastro, botões dos responsáveis | `Novo responsável` / `Tirar o responsável {n}` |
| Ficha, seção "Códigos de entrada" | `O paciente tem um código só dele. Os responsáveis usam um código só, o mesmo para todos. Cada pessoa digita o próprio celular no aplicativo e depois o código. O código vale por 24 horas e só pode ser usado uma vez em cada celular. Não dá para ver de novo um código já gerado: se alguém perdeu, gere outro. Gerar outro não desconecta quem já entrou.` |
| Ficha, bloco do paciente | título `Código do paciente`; `Celular: {telefone}`; `Há um código ativo, válido até {dh}.` / `Nenhum código ativo.`; botão `Gerar novo código do paciente` |
| Ficha, bloco dos responsáveis | título `Código dos responsáveis`; por responsável: `{nome} · {telefone}: há um código ativo, válido até {dh}.` / `{nome} · {telefone}: nenhum código ativo. Se já entrou, está tudo certo.`; botão `Gerar novo código dos responsáveis` |
| Ficha, "Adicionar responsável" | `Ao adicionar, aparece um novo código dos responsáveis, que vale para todos eles.` |
| Combobox | rótulo `Paciente`; `Continue digitando para ver menos nomes`; `Nenhum paciente com esse nome` |
| Carregando | `Carregando…` |

---

### Task 0: branch e plano

- [x] **Passo 1:** `git switch -c feat/ajustes-usabilidade` (a partir de `feat/ajustes-clinica`).
- [x] **Passo 2:** commit deste plano: `git add docs/superpowers/plans/2026-11-28-ajustes-de-usabilidade.md && git commit -m "docs: add plan for staff panel usability changes"`.

---

### Task 1: busca sem acento (`feat: search patients ignoring accents`)

**Arquivos:**
- Criar: `src/lib/busca.ts`, `src/lib/busca.test.ts`
- Criar: `prisma/migrations/20261128130000_unaccent/migration.sql`
- Modificar: `src/features/pacientes/cadastro.ts` (`listarPacientes`)
- Criar: `src/features/pacientes/busca.int.test.ts`

**Interfaces:**
- Produz: `normalizarParaBusca(texto: string): string`, `sugestoesPorNome<T extends { name: string }>(itens: readonly T[], termo: string, limite: number): { itens: T[]; temMais: boolean }`, `escaparParaLike(texto: string): string`, todos em `src/lib/busca.ts`. Também `LIMITE_DA_BUSCA = 1000` em `cadastro.ts`.

- [x] **Passo 1: escrever o teste unitário table-driven** em `src/lib/busca.test.ts`:

```ts
it.each([
  ["João", "joao"], ["CONCEIÇÃO", "conceicao"], ["  Maria  ", "maria"],
  ["Maria   das  Dores", "maria das dores"], ["Antônia", "antonia"], ["", ""],
])("normaliza %j para %j", (entrada, esperado) => expect(normalizarParaBusca(entrada)).toBe(esperado));

const NOMES = [{ name: "Maria da Silva" }, { name: "João Conceição" }, { name: "Antônia Pereira" }];
it.each([
  ["silva", ["Maria da Silva"]], ["joao", ["João Conceição"]], ["CONCEI", ["João Conceição"]],
  [" pereira ", ["Antônia Pereira"]], ["xyz", []], ["", ["Maria da Silva", "João Conceição", "Antônia Pereira"]],
])("sugere por qualquer parte do nome: %j", (termo, esperado) =>
  expect(sugestoesPorNome(NOMES, termo, 50).itens.map((n) => n.name)).toEqual(esperado));

it("corta no limite e avisa que há mais", () =>
  expect(sugestoesPorNome(NOMES, "", 2)).toEqual({ itens: NOMES.slice(0, 2), temMais: true }));

it.each([["100%", "100\\%"], ["a_b", "a\\_b"], ["c\\d", "c\\\\d"], ["maria", "maria"]])(
  "escapa %j para LIKE", (entrada, esperado) => expect(escaparParaLike(entrada)).toBe(esperado));
```

- [x] **Passo 2:** `pnpm test src/lib/busca.test.ts` → FALHA (módulo não existe).
- [x] **Passo 3: implementar `src/lib/busca.ts`.** `normalizarParaBusca`: `normalize("NFD")`, remover `\p{Diacritic}` (regex `/\p{Diacritic}/gu`), `toLowerCase()`, trocar `\s+` por um espaço, `trim()`. `sugestoesPorNome`: filtra com `normalizarParaBusca(item.name).includes(normalizarParaBusca(termo))`, mantém a ordem recebida, corta em `limite`. `escaparParaLike`: prefixa `\`, `%` e `_` com `\`.
- [x] **Passo 4:** `pnpm test src/lib/busca.test.ts` → PASSA.
- [x] **Passo 5: migration** `20261128130000_unaccent/migration.sql` com uma linha: `CREATE EXTENSION IF NOT EXISTS unaccent;`. A imagem `postgres:17-alpine` (`docker-compose.yml` e `deploy/oracle/compose.yml`) traz a extensão, e Neon e Supabase também. Rodar `pnpm db:deploy && pnpm db:test:prepare`.
- [x] **Passo 6: escrever o teste de integração** `src/features/pacientes/busca.int.test.ts` (com `resetDb`, `criarPaciente` de `@/test/db`). Pacientes: "João Conceição", "Maria da Silva", "Ana 100% Feliz", "Ana Feliz", mais 25 "Paciente Silva {nn}" para paginar.

```ts
it.each([
  ["joao", ["João Conceição"]], ["CONCEICAO", ["João Conceição"]], ["joão", ["João Conceição"]],
  ["100%", ["Ana 100% Feliz"]], ["a_a", []],
])("acha %j ignorando acento e maiúscula, sem curinga", async (busca, nomes) => {
  const { itens } = await listarPacientes({ pagina: 1, busca });
  expect(itens.map((p) => p.name)).toEqual(nomes);
});

it("pagina a busca e conta o total", async () => {
  const primeira = await listarPacientes({ pagina: 1, busca: "silva" });
  const segunda = await listarPacientes({ pagina: 2, busca: "silva" });
  expect([primeira.total, primeira.paginas, primeira.itens.length, segunda.itens.length]).toEqual([26, 2, 20, 6]);
});

it("não acha paciente anonimizado", async () => { /* anonimiza "João Conceição"; busca "joao" → [] */ });
it("combina a busca com 'só sem lembretes'", async () => { /* inscrição de push para "Maria da Silva"; busca "silva" + soSemLembretes → sem Maria */ });
```

- [x] **Passo 7:** `pnpm test src/features/pacientes/busca.int.test.ts` → FALHA (`joao` não acha "João").
- [x] **Passo 8: mudar `listarPacientes`.** Com `busca`, primeiro busca os ids:

```ts
async function idsComNome(busca: string): Promise<string[]> {
  const padrao = `%${escaparParaLike(busca.trim())}%`;
  const linhas = await db.$queryRaw<{ id: string }[]>`
    SELECT id FROM "Patient"
    WHERE "anonymizedAt" IS NULL AND unaccent(name) ILIKE unaccent(${padrao}::text) ESCAPE '\\'
    LIMIT ${LIMITE_DA_BUSCA}`;
  return linhas.map((l) => l.id);
}
```

No `where` do Prisma, troca `name: { contains… }` por `id: busca ? { in: await idsComNome(busca) } : undefined`. Ordem, paginação, `count` e `select` ficam como estão. Nunca interpolar a busca fora do template parametrizado.
- [x] **Passo 9:** `pnpm test` → PASSA. `pnpm lint && pnpm typecheck`.
- [x] **Passo 10:** commit `feat: search patients ignoring accents`.

---

### Task 2: busca enquanto digita (`feat: filter patients as you type`)

**Arquivos:**
- Criar: `src/app/(equipe)/admin/pacientes/BuscaDePacientes.tsx` (cliente)
- Modificar: `src/app/(equipe)/admin/pacientes/page.tsx:74-93`
- Modificar: `e2e/admin.spec.ts` (teste "mostra quem ativou os lembretes…", linhas 141-156)

**Interfaces:**
- Produz: `BuscaDePacientes({ busca, soSemLembretes }: { busca: string; soSemLembretes: boolean })`.

- [x] **Passo 1: escrever o e2e** em `e2e/admin.spec.ts`, `test("filtra enquanto digita, sem recarregar nem voltar para o topo")`:
  - `page.setViewportSize({ width: 390, height: 500 })`, entra como admin e vai a `/admin/pacientes`;
  - `await page.evaluate(() => { (window as Window & { semRecarregar?: boolean }).semRecarregar = true; })`;
  - rola até o campo (`page.getByLabel("Procurar pelo nome").scrollIntoViewIfNeeded()`) e lê `scrollY` (precisa ser `> 0`);
  - `pressSequentially("antonia")` sem Enter;
  - espera `page.waitForURL(/busca=antonia/)`, `linhaDe(page, "Maria das Dores Silva")` com `toHaveCount(0)` e "Antônia Pereira" visível;
  - confere `window.semRecarregar === true`, o mesmo `scrollY` (tolerância de 1px) e o foco ainda no campo (`toBeFocused()`);
  - `page.getByRole("button", { name: "Procurar" })` com `toHaveCount(0)`.
- [x] **Passo 2: adaptar o teste dos lembretes:** tira o clique em "Procurar". Marcar a caixa já leva a `semLembretes=1`.
- [x] **Passo 3:** `pnpm test:e2e e2e/admin.spec.ts -g "filtra enquanto digita"` → FALHA.
- [x] **Passo 4: implementar `BuscaDePacientes`.**
  - `<form method="get" action="/admin/pacientes">` por baixo (sem JavaScript, Enter envia).
  - O campo `busca` não é controlado (`defaultValue`). A caixa `semLembretes` tem `value="1"`.
  - `onSubmit` faz `preventDefault` e navega na hora.
  - `onChange` do campo: `setTimeout` de **300 ms** (ref para o timer, que é limpo a cada tecla e no unmount). A caixa navega sem espera.
  - `navegar()` monta `URLSearchParams` só com `busca` (texto aparado, se não vazio) e `semLembretes=1` (se marcada). Sem `pagina`, então volta à página 1. Chama `startTransition(() => router.replace(url, { scroll: false }))` (`useRouter` de `next/navigation`, `useTransition`).
  - `<p aria-live="polite">` sempre no DOM, com `Procurando…` quando `isPending`, e vazio quando parado.
  - Valores iniciais vêm das props, lidas pela página. Sem `useSearchParams`, então não precisa de Suspense.
  - Mesmo rótulo, `id="busca"` e classes do formulário de hoje.
- [x] **Passo 5:** na página, troca o `<form>` das linhas 74 a 93 por `<BuscaDePacientes busca={busca ?? ""} soSemLembretes={soSemLembretes} />`.
- [x] **Passo 6:** `pnpm test:e2e e2e/admin.spec.ts` → PASSA (incluindo o axe em `/admin/pacientes`).
- [x] **Passo 7:** `pnpm lint && pnpm typecheck && pnpm test`, depois commit `feat: filter patients as you type`.

---

### Task 3: cadastro em página própria (`feat: move patient sign-up to its own page`)

**Arquivos:**
- Criar: `src/app/(equipe)/admin/pacientes/novo/page.tsx`
- Criar: `src/app/(equipe)/admin/pacientes/novo/ResponsaveisDoCadastro.tsx` (cliente)
- Modificar: `src/components/FormularioDeAcao.tsx` (prop `limparAoConcluir`)
- Modificar: `src/app/(equipe)/admin/pacientes/page.tsx` (tira as linhas 18 e 39 a 68; põe o link)
- Modificar: `src/features/pacientes/actions.ts` (`revalidatePath` continua em `/admin/pacientes`)
- Modificar: `e2e/admin.spec.ts` (os três testes de cadastro, linhas 53-97, passam a usar `/admin/pacientes/novo`)

**Interfaces:**
- Consome: `MAX_RESPONSAVEIS` (`src/features/pacientes/responsaveis.ts`), `criarPacienteAction`.
- Produz: `ResponsaveisDoCadastro()`, sem props. Campos `responsavelNome{n}` e `responsavelTelefone{n}`, com n de 1 a N. Produz também `FormularioDeAcao` com `limparAoConcluir?: boolean` (padrão `false`).

- [x] **Passo 1: escrever os e2e** (helper `cadastrar(page, { nome, celular?, responsaveis: {nome, celular}[] })`, que abre `/admin/pacientes`, clica no link "Novo paciente", clica "Novo responsável" `responsaveis.length - 1` vezes e preenche):
  - `test("lista logo abaixo do título e abre o cadastro pelo botão Novo paciente")`: em `/admin/pacientes`, nenhum `getByLabel("Nome completo")`. O link "Novo paciente" leva a `/admin/pacientes/novo`. O axe passa nas duas.
  - `test.each([0, 1, 2])("cadastra paciente com %i responsável(is)")`: espera o `status` "{nome} foi cadastrado(a)". O formulário volta vazio: `Nome completo` com `toHaveValue("")` e uma linha só de responsável. A lista em `/admin/pacientes` mostra o paciente e "{n} responsável(is)".
  - `test("Novo responsável some na terceira linha")`: dois cliques → `getByRole("button", { name: "Novo responsável" })` com `toHaveCount(0)`. O foco está em "Nome do responsável 3" logo depois do segundo clique.
  - `test("tirar a linha do meio mantém as outras")` (Foco de revisão 3): preenche três linhas (A, B, C) e clica "Tirar o responsável 2". Agora "Nome do responsável 2" tem o valor de C. Cadastra, abre a ficha e confere A e C, sem B.
  - Os três testes atuais de cadastro mudam só a navegação, porque os textos dos avisos mudam na Tarefa 4.
- [x] **Passo 2:** `pnpm test:e2e e2e/admin.spec.ts` → FALHA.
- [x] **Passo 3: `FormularioDeAcao` com `limparAoConcluir`.** `const [versao, setVersao] = useState(0)`. A action passada a `useActionState` é um wrapper: espera `acao(anterior, formData)` e, se `limparAoConcluir && resultado.aviso`, faz `setVersao((v) => v + 1)`. Os `children` ficam num `<div key={versao} className="contents">`. `MensagemFormulario` fica fora dele. Sem a prop, nada muda.
- [x] **Passo 4: `ResponsaveisDoCadastro`.**
  - Estado `linhas: number[]` (ids estáveis de um contador em `useRef`), começando em `[0]`.
  - Renderiza o `fieldset` e a explicação de hoje (linhas 50 a 55 da página atual). Cada linha `i` tem `key={id}`, `Campo name={`responsavelNome${i + 1}`} rotulo={`Nome do responsável ${i + 1}`}` e `CampoTelefone` igual. A partir de `i ≥ 1`, um `<button type="button">Tirar o responsável {i + 1}</button>` (`classesBotaoPequeno("secundario")`).
  - "Novo responsável" (`type="button"`) aparece enquanto `linhas.length < MAX_RESPONSAVEIS`.
  - Foco: ref no input de nome da última linha, aplicado num `useEffect` quando `linhas.length` cresce (não no primeiro render).
- [x] **Passo 5: página `novo`.** `requireStaff(["ADMIN"])`, `metadata.title = "Novo paciente"`, `h1` "Novo paciente", explicação de hoje (linhas 44 a 45), `FormularioDeAcao acao={criarPacienteAction} limparAoConcluir` com `Campo nome`, `CampoTelefone` (mesmo rótulo de hoje) e `<ResponsaveisDoCadastro />`. Link "Voltar para pacientes" com a classe do link de `agenda/nova`.
- [x] **Passo 6: lista.** Tira `LINHAS_DE_RESPONSAVEL`, a seção "Cadastrar paciente" e os imports que sobrarem. O título vira `<div className="flex flex-wrap items-center justify-between gap-3">` com o `h1` e `<Link href="/admin/pacientes/novo" className={classesBotaoPequeno()}>Novo paciente</Link>`.
- [x] **Passo 7:** na action, `criarPacienteAction` continua com `revalidatePath("/admin/pacientes")`. Não precisa revalidar `novo`.
- [x] **Passo 8:** `pnpm test:e2e` → PASSA. `pnpm lint && pnpm typecheck && pnpm test`.
- [x] **Passo 9:** commit `feat: move patient sign-up to its own page`.

---

### Task 4: dois códigos de entrada (`feat: share one login code among guardians`)

**Arquivos:**
- Modificar: `src/features/auth/otp.ts` (+ `issueSharedClinicCode`), `src/features/auth/otp.int.test.ts`
- Modificar: `src/features/pacientes/responsaveis.ts` (+ `emitirCodigoDosResponsaveis`; `adicionarResponsavel`, `atualizarResponsavel`), `src/features/pacientes/responsaveis.int.test.ts`
- Modificar: `src/features/pacientes/cadastro.ts` (`criarPaciente`, `gerarCodigoDeAcesso`, `ParaQuem`; tira `CodigoDoNumero` e `telefoneDoCodigo`), `src/features/pacientes/cadastro.int.test.ts`
- Modificar: `src/features/pacientes/actions.ts` (avisos, `lerParaQuem`)
- Modificar: `src/app/(equipe)/admin/pacientes/[id]/page.tsx:63-109, 165, 229-232`, `src/app/(equipe)/admin/pacientes/novo/page.tsx` (texto)
- Modificar: `e2e/admin.spec.ts` (`codigoDoAviso` e os testes de código)

**Interfaces:**
- Produz em `otp.ts`: `issueSharedClinicCode(tx: Tx, input: { phones: readonly [string, ...string[]]; agora?: Date; gerarCodigo?: () => string }): Promise<CodigoEmitido>`. Sorteia uma vez e chama `issueClinicCode(tx, { phone, agora, gerarCodigo: () => code })` para cada telefone, com o mesmo `agora`, então todos vencem no mesmo `expiresAt`.
- Produz em `responsaveis.ts`: `emitirCodigoDosResponsaveis(tx: Tx, phones: readonly string[], agora: Date): Promise<CodigoEmitido | null>`. Devolve `null` se `phones` estiver vazio. Senão, separa em `[primeiro, ...resto]` e chama `issueSharedClinicCode`.
- Produz em `cadastro.ts`: `type ParaQuem = "paciente" | "responsaveis"`; `type CodigosDoCadastro = { paciente: CodigoEmitido | null; responsaveis: CodigoEmitido | null }`; `criarPaciente(...): Promise<Result<{ id: string; codigos: CodigosDoCadastro }, ErroDePaciente>>`; `gerarCodigoDeAcesso(actor, patientId, para: ParaQuem = "paciente", deps)` com a mesma assinatura de retorno.
- `adicionarResponsavel` continua com `{ guardianId, codigo: CodigoEmitido }`. Agora o código é o compartilhado: `issueSharedClinicCode(tx, { phones: [dados.phone, ...paciente.guardians.map((g) => g.phone)], agora })`. `atualizarResponsavel` continua com `{ codigo: CodigoEmitido | null }`. Com o celular mudado, chama `issueSharedClinicCode` com `[dados.phone, ...os outros]` **depois** de `retirarAcessoDoNumero` do número antigo.

- [x] **Passo 1: testes de `otp.int.test.ts`:**
  - `it("emite o mesmo código para vários celulares, cada um usa uma vez")`: `issueSharedClinicCode` com 2 telefones → `verifyOtp` ok nos dois com o mesmo código, e a segunda tentativa no primeiro dá `expired`.
  - `it("emitir código não mexe em nenhuma sessão")`: cria 2 sessões (`createPatientSession`), tira um retrato de `db.session.findMany({ orderBy: { id: "asc" } })`, chama `issueClinicCode` e `issueSharedClinicCode` → o retrato fica igual (`toEqual`).
- [x] **Passo 2: testes de `cadastro.int.test.ts`.** Troca o helper `cadastrar` para devolver `codigos: CodigosDoCadastro`. Testes que mudam:
  - `"gera um código para cada número cadastrado"` vira `it("com 2 responsáveis: um código do paciente e um só para os responsáveis")`. Cada celular de responsável entra com `codigos.responsaveis.code`, uma vez. O do paciente entra só com `codigos.paciente.code`. Os dois códigos existem e `expiresAt` é igual.
  - `it("o código dos responsáveis não entra pelo celular do paciente, e vice-versa")`: se os códigos forem diferentes, `verifyOtp(TELEFONE, responsaveis.code)` dá `invalid`, e o inverso também.
  - `"cadastra paciente sem celular próprio…"`: `codigos` igual a `{ paciente: null, responsaveis: expect.anything() }`. Novo caso: paciente sem responsáveis → `{ paciente: expect.anything(), responsaveis: null }`.
  - `"gera novo código para o número do responsável escolhido"` vira `it("gerar novo código dos responsáveis invalida o anterior de quem não entrou e não mexe nas sessões")`. Filha 1 entra (sessão criada pelo `createPatientSession` depois de `verifyOtp`). Retrato das sessões. `gerarCodigoDeAcesso(admin, id, "responsaveis")`. Filha 2 não entra com o código antigo e entra com o novo. Filha 1 entra com o novo. O retrato das sessões é igual ao de antes, e o código do paciente continua ativo (`clinicCodeStatus(TELEFONE)` não nulo).
  - `it("recusa 'responsaveis' para paciente sem responsáveis")` → `{ ok: false, error: "nao_encontrado" }`, sem novo `OtpChallenge` nem auditoria.
  - Auditoria de `gerar_codigo`: `details` igual a `{ para: "paciente", validoAte }` e `{ para: "responsaveis", validoAte, responsaveis: 2 }`, sem código nem telefone (como no teste atual). O teste de `paciente.criar` continua com `codigoValidoAte`.
- [x] **Passo 3: testes de `responsaveis.int.test.ts`:**
  - `"gera o código do número do responsável…"` vira `it("adicionar gera um código novo para todos os responsáveis")`. O código antigo da filha 1 (cadastro) deixa de valer, e o novo entra na filha 1 e no responsável novo.
  - `it("adicionar não desconecta quem já entrou")`: sessão da filha 1 antes, adiciona o responsável 2 → retrato das sessões igual.
  - `it("remover não gera código novo")`: 2 responsáveis com código pendente. Remove um, e o outro ainda entra com o código do cadastro. Sem `OtpChallenge` novo (`count` antes e depois).
  - `"trocar o celular do responsável…"` ganha o Foco de revisão 4: 3 responsáveis, o 2 e o 3 com sessão. Troca o celular do 1. O número antigo perde a sessão e o código, os 3 números atuais entram com o mesmo código novo (os que já entraram também podem usar, porque o desafio novo é deles), e as sessões do 2 e do 3 continuam.
- [x] **Passo 4:** `pnpm test` → FALHA (tipos e funções novas).
- [x] **Passo 5: implementar** `issueSharedClinicCode` e `emitirCodigoDosResponsaveis`, e depois:
  - `criarPaciente`: dentro da transação, `paciente = dados.phone ? await issueClinicCode(tx, { phone: dados.phone, agora }) : null` e `responsaveis = await emitirCodigoDosResponsaveis(tx, dados.responsaveis.map((r) => r.phone), agora)`, em sorteios separados. `codigoValidoAte` da auditoria = `(paciente ?? responsaveis)?.expiresAt.toISOString() ?? null`.
  - `gerarCodigoDeAcesso`: `"paciente"` continua como hoje, e `para` na auditoria vira `"paciente"`. `"responsaveis"` faz `tx.patientGuardian.findMany({ where: { patientId }, select: { phone: true }, take: MAX_RESPONSAVEIS })` e chama `emitirCodigoDosResponsaveis`. Se der `null`, devolve `err("nao_encontrado")`. Auditoria `{ para: "responsaveis", validoAte, responsaveis: n }`.
  - Tirar `CodigoDoNumero` e `telefoneDoCodigo`.
- [x] **Passo 6: avisos em `actions.ts`.** Trocar `avisoDosCodigos` por `avisoDoCadastro(codigos: CodigosDoCadastro): string`, que cobre as três linhas de cadastro da tabela de textos. Acrescentar `avisoDoCodigoDosResponsaveis(codigo: CodigoEmitido): string`, usado em `gerarCodigoAction` (quando `para === "responsaveis"`), `adicionarResponsavelAction` e `atualizarResponsavelAction`. `lerParaQuem` devolve `"responsaveis"` quando `texto(formData, "para") === "responsaveis"` e `"paciente"` nos outros casos. Escrever os textos exatamente como na tabela.
- [x] **Passo 7: ficha.** Troca `Numero`, `CodigoDoNumero` e `CodigosDeEntrada` por:
  - `CodigoDoPaciente({ patientId, phone })` (async): chama `clinicCodeStatus(phone)`. É um `div` com `h3`, os textos do bloco do paciente e um `FormularioDeAcao` com `para=paciente`. Só aparece se `paciente.phone`.
  - `CodigoDosResponsaveis({ patientId, responsaveis })` (async): faz `Promise.all(responsaveis.map((r) => clinicCodeStatus(r.phone)))`. Tem `h3`, `ul` com uma linha por responsável e um `FormularioDeAcao` com `para=responsaveis`. Só aparece se houver responsáveis.
  - `CodigosDeEntrada` mantém o `section aria-labelledby="codigo"` "Códigos de entrada", o texto novo e o "Paciente inativo não recebe código.". Troca também o texto de "Adicionar responsável" (linha 165) e, em `novo/page.tsx`, a explicação do cadastro.
- [x] **Passo 8: e2e.** `codigoDoAviso(page, rotulo: "Código de entrada" | "Código do paciente" | "Código dos responsáveis (o mesmo para todos)" | "Novo código dos responsáveis")` lê `new RegExp(`${escapar(rotulo)}: (\\d{3}) (\\d{3})\\.`)` do `status`. Mudanças:
  - "cadastra paciente com responsável…" espera "Código dos responsáveis (o mesmo para todos):" e nenhum "Código do paciente".
  - Novo `test("cadastro com paciente e 2 responsáveis mostra dois códigos e os dois responsáveis entram com o mesmo")`, com dois contextos de navegador.
  - "responsável entra com o código do celular dele…" lê `"Novo código dos responsáveis"`.
  - "responde igual ao código errado…" e "gera novo código na página do paciente…" clicam em "Gerar novo código do paciente".
  - Novo `test("gera novo código dos responsáveis na ficha")`: na Antônia, adiciona um responsável, clica "Gerar novo código dos responsáveis" e espera o `status` com "Quem já entrou continua conectado". O axe passa.
- [x] **Passo 9:** `pnpm test && pnpm test:e2e` → PASSA (incluindo `e2e/entrada.spec.ts` inteiro). `pnpm lint && pnpm typecheck`.
- [x] **Passo 10:** commit `feat: share one login code among guardians`.

---

### Task 5: combobox em "Nova consulta" (`feat: search patient by name when scheduling`)

**Arquivos:**
- Criar: `src/components/EscolherPaciente.tsx` (cliente)
- Modificar: `src/app/(equipe)/admin/agenda/nova/page.tsx:33-42`
- Modificar: `src/features/pacientes/cadastro.ts` (`pacientesParaAgendar`)
- Modificar: `src/features/agenda/actions.ts:61` (mensagem do `patientId`)
- Modificar: `e2e/admin.spec.ts` (`preencherConsulta`, linhas 22-27)

**Interfaces:**
- Consome: `sugestoesPorNome` (Tarefa 1).
- Produz: `pacientesParaAgendar(): Promise<{ id: string; name: string }[]>`, com o nome nulo filtrado por `flatMap`, sem `as`. Produz também `EscolherPaciente({ pacientes }: { pacientes: readonly { id: string; name: string }[] })` e `MAX_SUGESTOES = 50`, dentro do componente.

- [x] **Passo 1: e2e.** `preencherConsulta` passa a usar `page.getByRole("combobox", { name: "Paciente" }).fill(consulta.paciente)` e depois `press("Enter")`. Novos testes:
  - `test("agenda escolhendo o paciente só pelo teclado, sem acento")`: `pressSequentially("antonia")`. A opção "Antônia Pereira" aparece com `aria-selected="true"`. Enter fecha a lista, e o campo mostra "Antônia Pereira". Preenche dia e hora, agenda e confere a linha na agenda. O axe passa com a lista aberta e fechada.
  - `test("acha por parte do nome e diz quando não há ninguém")`: "silva" → 2 opções (Maria e José). "xyz" → texto "Nenhum paciente com esse nome". ↓, ↑ e Esc fecham ou navegam (`aria-expanded`).
  - `test("recusa agendar sem escolher na lista")` (Foco de revisão 1 e 5): escolhe "Antônia Pereira", apaga uma letra, preenche dia e hora e clica Agendar → `alertaDoFormulario` "Escolha o paciente na lista.".
- [x] **Passo 2:** `pnpm test:e2e e2e/admin.spec.ts` → FALHA.
- [x] **Passo 3: implementar `EscolherPaciente`** (padrão APG "combobox with listbox popup", autoseleção da primeira opção):
  - `label htmlFor="paciente"` "Paciente" (classes de `Campo`).
  - `<input id="paciente" role="combobox" aria-autocomplete="list" aria-expanded aria-controls="paciente-lista" aria-activedescendant={ativa ? `paciente-opcao-${ativa.id}` : undefined} autoComplete="off">`, sem `name`.
  - `<ul id="paciente-lista" role="listbox" aria-label="Pacientes">` com `<li role="option" id aria-selected>`, só quando aberta.
  - `<input type="hidden" name="patientId" value={escolhido?.id ?? ""}>`.
  - Estado: `texto`, `aberta`, `indiceAtivo` (0 ao filtrar) e `escolhido`. `onChange` atualiza o texto, abre a lista, zera o índice e **limpa `escolhido`**.
  - Teclas: ↓/↑ mudam o índice (e ↓ abre a lista se estiver fechada); Enter com a lista aberta e uma opção ativa faz `preventDefault` e escolhe; Esc fecha; Tab não é interceptado e fecha no `onBlur`. Escolher põe `texto = nome` e fecha.
  - Mouse: `onMouseDown={(e) => e.preventDefault()}` no `li` (o campo não perde o foco) e `onClick` escolhe.
  - Mensagens num `<p aria-live="polite">` fora do listbox: "Continue digitando para ver menos nomes" se `temMais`, e "Nenhum paciente com esse nome" se não houver itens e houver texto.
  - Altura das opções ≥ 44px. A lista com `max-h` e rolagem: o item ativo faz `scrollIntoView({ block: "nearest" })`.
- [x] **Passo 4:** a página troca `<Selecao>` por `<EscolherPaciente pacientes={pacientes} />`. Tira o import de `Selecao` se sobrar (`Selecao` continua em `Campo.tsx`). O grep confirma que não há outro `<select>` de paciente.
- [x] **Passo 5:** em `agenda/actions.ts`, `esquemaAgendar.patientId` vira `z.string().min(1, "Escolha o paciente na lista.").max(40)`. O `id` compartilhado fica como está.
- [x] **Passo 6:** `pnpm test:e2e` → PASSA. `pnpm lint && pnpm typecheck && pnpm test`.
- [x] **Passo 7:** commit `feat: search patient by name when scheduling`.

---

### Task 6: medir e corrigir a lentidão (`perf: add loading states and fix slow pages`)

**Arquivos:**
- Criar: `scripts/medir-navegacao.ts`
- Criar: `src/components/Carregando.tsx`, `src/app/(equipe)/admin/loading.tsx`, `src/app/(paciente)/loading.tsx`
- Modificar: só o que a medição apontar (candidatos no Passo 5)

**Interfaces:**
- Produz: `Carregando()`, sem props, um Server Component.

- [x] **Passo 1: script de medição** `scripts/medir-navegacao.ts`.
  - Roda com `pnpm exec tsx scripts/medir-navegacao.ts`.
  - Usa `chromium` de `@playwright/test` contra `MEDIR_URL` (padrão `http://localhost:3000`).
  - Entra pela tela com `SEED_ADMIN_EMAIL` e `SEED_ADMIN_PASSWORD` do `.env`.
  - Mede, clicando pela navegação (`NavEquipe` ou links da página), agenda → pacientes → ficha da 1ª linha → nova consulta → configurações.
  - Na área do paciente: gera um código para `MEDIR_TELEFONE` (padrão `+5562900000002`, Antônia do seed) com `issueClinicCode`, carregado depois do `.env` como em `e2e/codigo.ts`, entra e mede início → consultas → histórico → falar.
  - Tempo de cada passo: do clique até o `h1` da página nova visível.
  - 3 rodadas. Imprime uma tabela com a mediana e o máximo de cada transição.
- [x] **Passo 2: medir antes.** `pnpm build && pnpm start` (seed com `SEED_DEMO="true"`), rodar o script e preencher a coluna "Antes" abaixo.
- [x] **Passo 3: `Carregando`.** `<div className="flex flex-col gap-4" aria-busy="true">` com `<p role="status" className="text-xl font-bold">Carregando…</p>` e três blocos `h-14 rounded-xl bg-borda animate-pulse motion-reduce:animate-none`. Cores dos tokens (contraste do texto já validado). `admin/loading.tsx` devolve `<Carregando />`. `(paciente)/loading.tsx` devolve o mesmo dentro de `<div className="mx-auto w-full max-w-xl px-4 py-4">`.
- [x] **Passo 4:** medir de novo e anotar o ganho do `loading.tsx` (tempo até aparecer algo e tempo até o `h1`). Rodar `pnpm test:e2e` (o axe não pode pegar o esqueleto no meio: `esperarSemViolacoesDeAcessibilidade` já espera o `<title>`).
- [x] **Passo 5: gargalos, só os que a medição mostrar acima de 1 s.** Candidatos para conferir:
  - `getSession` já usa `cache()` (`http.ts:37`). O layout do admin faz `requireStaff` → `buscarUsuario` em sequência, e isso é dependência real.
  - `obterClinica()` é chamado em `CascaPaciente` e em várias páginas: se repetir na mesma requisição, envolver em `cache()` do React.
  - A ficha faz `buscarPaciente` → `Promise.all`, e depois N `clinicCodeStatus` (até 4 consultas). Se pesar, criar uma consulta só com `phone: { in }`.
  - Listas sem `take`: `grep -rn "findMany" src/features` e conferir cada uma.
  - Índices: os filtros de `Appointment` da agenda (`scheduledAt`, `status`) e `OtpChallenge(phone, consumedAt)`. Ver `prisma/schema.prisma`. Índice novo só se o `EXPLAIN ANALYZE` mostrar seq scan com custo real.
  - Prefetch e `cacheComponents` / `use cache` só se a medição mostrar ganho. Nunca para dados por usuário ou por sessão.
- [x] **Passo 6:** medir depois e preencher "Depois". A meta é < 1 s por troca de página no build de produção local. Se alguma transição ficar acima disso, registrar o motivo na tabela.
- [x] **Passo 7:** `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`. Commit `perf: add loading states and fix slow pages`, com a tabela antes/depois (medianas) no corpo da mensagem e o plano atualizado junto.

**Medições (build de produção local, mediana de 3, em ms):**

| Transição | Antes | Com `loading.tsx` (até o esqueleto / até o `h1`) | Depois |
|---|---|---|---|
| agenda → pacientes | 139 | 14 / 367 | 367 |
| pacientes → ficha | 134 | sem esqueleto / 97 | 97 |
| agenda → nova consulta (a ficha não tem link) | 34 | sem esqueleto / 71 | 71 |
| nova consulta → configurações | 38 | 2 / 324 | 324 |
| início → consultas (paciente) | 77 | 13 / 75 | 75 |
| consultas → histórico (paciente) | 32 | 5 / 308 | 308 |
| histórico → falar (paciente) | 26 | 4 / 308 | 308 |

Notas: medianas de 3 rodadas, em ms, do clique até o `h1` novo (`scripts/medir-navegacao.ts`, build de produção local, banco local com a demonstração). Nenhuma troca passou de 1 s, então nenhum gargalo foi corrigido: a coluna "Depois" é a medição com `loading.tsx`. Com ele o esqueleto aparece em poucos ms (2 a 14 ms; nas trocas sem esqueleto a resposta chegou antes), mas o `h1` das páginas rápidas passa de cerca de 30 ms para cerca de 315 ms: o React segura por 300 ms a troca do esqueleto pelo conteúdo (confirmado: `FALLBACK_THROTTLE_MS = 300` em `node_modules/next/dist/compiled/react-dom/cjs/react-dom-client.production.js`, por volta das linhas 12189-12202). O conteúdo aparece em max(dados prontos, esqueleto mostrado + 300 ms), então o custo só existe em páginas que respondem em menos de 300 ms; o esqueleto em si aparece em 2 a 14 ms. O `loading.tsx` do paciente ficou em cada rota do menu (`inicio`, `consultas`, `historico`, `falar`), e não em `(paciente)/loading.tsx` como o plano decidia: com ele em `(paciente)`, `/entrar` mostrava só o esqueleto sem JavaScript (falhava o e2e "o paciente chega à tela do código mesmo assim"). Em rede e banco reais, em que a página já leva mais que isso, o atraso some. A ficha não tem link para agendar: "agenda → nova consulta" é medido pela agenda (ficha → agenda → Nova consulta). **Limite sem JavaScript:** com o JavaScript totalmente desligado, as páginas sob `/admin/loading.tsx` mostram só o esqueleto (a troca em streaming do React precisa de scripts na página); por isso os `loading.tsx` do paciente ficam por rota do menu e `/entrar` continua funcionando sem JS. O e2e da equipe sem JS (`e2e/entrada.spec.ts`, "a equipe entra mesmo assim") só confere a URL.

**Revisão das consultas (spec §6, passo 3), feita em 2026-11-29 sem depender da medição:**

- **`await` em sequência:** as páginas fazem `requireStaff`/`requirePatient` antes dos dados. Isso é de propósito: nenhuma consulta roda antes de conferir a sessão. Depois disso, as consultas independentes já usam `Promise.all` (início do paciente, nova consulta, ficha). O layout do admin faz `requireStaff` → `buscarUsuario(session.userId)`, que depende do resultado anterior. Não há o que juntar.
- **Consultas repetidas:** `getSession` e `obterClinica` já usam `cache()` do React.
- **Listas:** todas as `findMany` de `src/features` têm `take`.
- **Índices:** um banco descartável recebeu as migrations e cerca de 10 vezes o volume de uma clínica movimentada: 5 mil pacientes, 5 mil responsáveis, 250 mil consultas, 30 mil sessões e 100 mil códigos. O `EXPLAIN ANALYZE` foi rodado nas consultas principais. Agenda do dia, consultas futuras, histórico, job de lembretes, código ativo, invalidar códigos e sessão pelo token usam índice e levam de 0,1 a 3,6 ms. Usam seq scan, mas com custo baixo: encerrar as sessões de um número por `verifiedPhone` (5,2 ms), `pacientesDoTelefone` (2,0 ms, por causa do `OR` com o responsável) e a busca sem acento (8,9 ms, porque `LIKE '%…%'` não usa índice B-tree). Nenhuma passa de 10 ms, então nenhum índice novo foi criado. Se a tabela `Session` crescer muito, o primeiro candidato é `@@index([verifiedPhone])`. Para a busca, seria `pg_trgm`.

---

### Task 7: documentação (`docs: update docs for usability changes`)

**Arquivos:**
- Modificar: `README.md`, `docs/requisitos.md`, `docs/superpowers/specs/2026-11-16-codigo-de-acesso-do-paciente-design.md`, `docs/superpowers/specs/2026-11-27-ajustes-apos-conversa-com-a-clinica-design.md`

- [x] **Passo 1: README.** Na seção de decisões:
  - (a) dois códigos, do paciente e dos responsáveis (o mesmo para todos), e por quê. Gerar outro não desconecta. Responsável novo ou celular trocado gera um código novo para todos. Celular que é responsável em mais de uma ficha (ou paciente numa e responsável noutra): vale o último código emitido para aquele número, e `pacientesDoTelefone` lista todos.
  - (b) busca sem acento com `unaccent`, que exige a extensão no Postgres (`CREATE EXTENSION` vem na migration). Teto de 1000 ids na busca.
  - (c) o combobox filtra no cliente até 1000 pacientes. Acima disso, trocar por busca no servidor com debounce e `LIMIT` (não implementado).
  - (d) `scripts/medir-navegacao.ts` e como rodar.
- [x] **Passo 2:** em `docs/requisitos.md`, atualizar os requisitos de entrada (código) e de cadastro e busca de pacientes com as mesmas regras.
- [x] **Passo 3:** nos specs de 2026-11-16 e 2026-11-27, acrescentar no topo da seção afetada: "Atualizado por `2026-11-28-ajustes-de-usabilidade-design.md`: dois códigos (paciente e responsáveis)". No de 2026-11-27, seção 6, trocar "um código para cada celular" pela regra nova.
- [x] **Passo 4:** conferir a lista de critérios de aceite do spec (seção 9). Commit `docs: update docs for usability changes`.
