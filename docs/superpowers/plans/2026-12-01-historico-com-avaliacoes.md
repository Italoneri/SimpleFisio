# Histórico com avaliações Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tela depois da nota muda conforme a nota, e o Histórico mostra a avaliação da pessoa da sessão, com ver, excluir e enviar de novo.

**Architecture:** Regras puras novas em `src/features/avaliacoes/regras.ts`; consultas e gravações em `avaliacoes.ts` (sempre filtradas por `patientId` + `respondentKey` da sessão); Server Actions em `actions.ts`; páginas server-side que funcionam sem JavaScript. Refazer reaproveita `/inicio/avaliar/[id]?refazer=1` e atualiza a linha existente.

**Tech Stack:** Next.js (App Router, ler `node_modules/next/dist/docs/` antes de mexer em rotas), Prisma, Zod, Vitest (`*.int.test.ts` com banco), Playwright.

**Spec:** `docs/superpowers/specs/2026-12-01-historico-com-avaliacoes-design.md`

## Global Constraints

- Textos exatos: "Sentimos muito pelo que aconteceu." / "O que podemos melhorar?" (nota 1–3); "Que bom que você gostou!" / "O que foi bom?" (nota 4–5).
- Nota baixa = 1, 2 ou 3. Nota alta = 4 ou 5. "Quero que a clínica me ligue sobre isso" só aparece e só grava em nota baixa.
- Prazo para enviar de novo ou avaliar: o mesmo `JANELA_DA_AVALIACAO_DIAS` (7) contado do fim da consulta, com os mesmos status/`NAO_VAI` de hoje.
- Refazer mantém `id` e `createdAt` da linha; limpa `topics`, `comment`, `wantsContact`, `detailsAt`, `calledAt`, `calledById`, `commentErasedAt`.
- Excluir sempre permitido, só a linha da pessoa da sessão.
- Sem `confirm()` do navegador; formulários funcionam com JavaScript desligado.
- Páginas novas fora de `loading.tsx`: mover a lista para `src/app/(paciente)/historico/(com-carregamento)/` (page + loading), sem mudar a URL.
- Testes com nome em verbo de 3ª pessoa, sem "should". Commits `feat:`/`fix:`/`test:` em minúscula, sem ticket.

## Review Focus

- Responsável abrindo `/historico/[id]` de consulta que só o paciente avaliou: vê "sem avaliação", nunca a do paciente → teste `naoMostraAvaliacaoDeOutraPessoa` (Task 2).
- Id de consulta de outro paciente em `/historico/[id]`, `/excluir` ou `?refazer=1`: volta ao Histórico/Início sem vazar nada → testes `recusaConsultaDeOutroPaciente` (Task 2) e `rotaDeOutraConsultaVoltaAoHistorico` (Task 4).
- `?refazer=1` em consulta fora do prazo: nota page redireciona, `refazerNota` devolve erro → teste `recusaRefazerForaDoPrazo` (Task 2).
- Envio duplo de "Sim, excluir" (voltar do navegador): segundo envio não quebra → teste `excluirDuasVezesNaoQuebra` (Task 2).
- Nota 5 com `querContato=sim` forjado no POST: grava `wantsContact=false` → teste `ignoraPedidoDeContatoEmNotaAlta` (Task 2).

---

### Task 1: Regras de prazo e de nota baixa

**Files:**
- Modify: `src/features/avaliacoes/regras.ts`
- Test: `src/features/avaliacoes/regras.test.ts`

**Interfaces:**
- Produces: `dentroDoPrazo(consulta: ConsultaAvaliavel, agora: Date): boolean` (as condições de `podeSerAvaliada` sem a de respostas; `podeSerAvaliada` passa a usar ela); `ehNotaBaixa(nota: Nota): boolean` (`nota <= 3`).

- [ ] **Step 1: Testes que falham** — `describe("dentroDoPrazo")` table-driven: terminou há 1h → true; há 7 dias + 1 min → false; ainda não terminou → false; status `FALTOU`/`CANCELADA` → false; `patientResponse: "NAO_VAI"` → false; já respondida → **true** (diferença para `podeSerAvaliada`). `describe("ehNotaBaixa")`: `[1,2,3]` → true, `[4,5]` → false.
- [ ] **Step 2:** `pnpm test src/features/avaliacoes/regras.test.ts` → FAIL (não exportado).
- [ ] **Step 3:** Implementar e refatorar `podeSerAvaliada` para `dentroDoPrazo(...) && !respostas.some(...)`.
- [ ] **Step 4:** Mesmo comando → PASS, incluindo os testes antigos.
- [ ] **Step 5:** Commit `feat: add feedback window and low rating rules`.

### Task 2: Domínio — ver, refazer, excluir, nota alta sem contato

**Files:**
- Modify: `src/features/avaliacoes/avaliacoes.ts`
- Test: `src/features/avaliacoes/avaliacoes.int.test.ts`

**Interfaces:**
- Consumes: `dentroDoPrazo`, `ehNotaBaixa`, `ehNota` (Task 1).
- Produces:
  - `type MinhaAvaliacao = { nota: Nota | null; temas: FeedbackTopic[]; comentario: string | null; comentarioApagado: boolean; querContato: boolean }`
  - `avaliacoesNoHistorico(session: SessionData, consultas: readonly ConsultaAvaliavel[], agora?: Date): Promise<Map<string, { avaliacao: MinhaAvaliacao | null; podeAvaliar: boolean }>>` — uma query `findMany` com `appointmentId: { in }`; `podeAvaliar = dentroDoPrazo`. Sessão de equipe ou pessoa removida → `Map` vazio.
  - `minhaAvaliacao(session: SessionData, appointmentId: string, agora?: Date): Promise<{ consulta: { id: string; startsAt: Date }; avaliacao: MinhaAvaliacao | null; podeAvaliar: boolean } | null>` — `null` se a consulta não é do paciente da sessão.
  - `consultaParaRefazer(session: SessionData, appointmentId: string, agora?: Date): Promise<{ id: string; startsAt: Date } | null>` — só se já respondida pela pessoa e `dentroDoPrazo`.
  - `refazerNota(session: SessionData, appointmentId: string, nota: Nota | null, agora?: Date): Promise<Result<"refeita", "nao_pode_refazer">>` — `updateMany` na linha da pessoa com `nota` e os campos limpos (Global Constraints), dentro do prazo. Log `avaliacao.refeita` `{ appointmentId, respondent, nota }`.
  - `excluirAvaliacao(session: SessionData, appointmentId: string): Promise<Result<"excluida" | "nada_para_excluir", "nao_pode_excluir">>` — `deleteMany`; count 0 → `ok("nada_para_excluir")`. Log `avaliacao.excluida` `{ appointmentId, respondent }`.
  - `avaliacaoParaDetalhar` passa a devolver `{ startsAt: Date; nota: Nota }`.
  - `contarMais` grava `wantsContact: false` quando a nota da linha não é baixa.

- [ ] **Step 1: Testes que falham** (no `describe` existente, usando `maria`, `ana`, `consultaId`, `AGORA`):
  - `mostraSoAAvaliacaoDaPessoaNoHistorico`: Maria dá 2 e conta mais (tema `ATENDIMENTO`, comentário "Demorou"); `avaliacoesNoHistorico(maria, [consulta])` → `{ avaliacao: { nota: 2, temas: ["ATENDIMENTO"], comentario: "Demorou", comentarioApagado: false, querContato: false }, podeAvaliar: true }`.
  - `naoMostraAvaliacaoDeOutraPessoa`: só Maria avalia; `minhaAvaliacao(ana, consultaId)` → `avaliacao: null`.
  - `recusaConsultaDeOutroPaciente`: consulta de outro paciente → `minhaAvaliacao` `null`, `excluirAvaliacao` `err("nao_pode_excluir")`, `consultaParaRefazer` `null`.
  - `refazMantendoCriacaoELimpandoDetalhes`: Maria dá 1 com contato, recepção liga (`calledAt` setado direto no banco); `refazerNota(maria, consultaId, 5, AGORA + 1 dia)` → `ok("refeita")`; linha tem mesmo `id` e `createdAt`, `rating 5`, `topics []`, `comment null`, `wantsContact false`, `detailsAt null`, `calledAt null`; `avaliacaoParaDetalhar` volta a abrir.
  - `recusaRefazerForaDoPrazo`: consulta terminada há 7 dias + 1 min → `err("nao_pode_refazer")`; `consultaParaRefazer` `null`.
  - `recusaRefazerSemAvaliacao`: ninguém avaliou → `err("nao_pode_refazer")`.
  - `refazerNaoSeguraOCartaoPorMaisTempo`: Maria avalia consulta A; refaz 3 dias depois; `avaliacaoPendente` para uma consulta B (terminada depois de A) volta no mesmo dia que voltaria sem o refazer (7 dias após o `createdAt` original).
  - `excluiSoAAvaliacaoDaPessoa`: Maria e Ana avaliam; `excluirAvaliacao(maria)` → `ok("excluida")`; sobra só a de Ana; `minhaAvaliacao(maria).podeAvaliar` true.
  - `excluirDuasVezesNaoQuebra`: segunda chamada → `ok("nada_para_excluir")`.
  - `ignoraPedidoDeContatoEmNotaAlta`: nota 5, `contarMais` com `querContato: true` → `wantsContact false`; nota 3 → `true`.
  - `avaliacaoParaDetalharDevolveANota`: nota 4 → `{ startsAt, nota: 4 }`.
- [ ] **Step 2:** `pnpm test src/features/avaliacoes/avaliacoes.int.test.ts` (banco local no ar, ver `local-env-startup`) → FAIL.
- [ ] **Step 3:** Implementar. `pessoaDaSessao` e `chaveDaPessoa` já existem: reusar. `comentarioApagado = commentErasedAt !== null`.
- [ ] **Step 4:** Mesmo comando + `src/features/pacientes/lgpd.int.test.ts` → PASS.
- [ ] **Step 5:** Commit `feat: view, redo and delete own appointment feedback`.

### Task 3: Tela por nota, modo refazer e "Ver histórico"

**Files:**
- Modify: `src/features/avaliacoes/actions.ts`, `src/app/(paciente)/inicio/avaliar/[id]/page.tsx`, `.../[id]/mais/page.tsx`, `.../[id]/obrigado/page.tsx`
- Modify: `e2e/avaliacao.spec.ts`

**Interfaces:**
- Consumes: `consultaParaRefazer`, `refazerNota`, `avaliacaoParaDetalhar` (com `nota`), `ehNotaBaixa`.
- Produces: URL `/inicio/avaliar/[id]?refazer=1`; campo oculto `refazer=sim` no formulário da nota.

- [ ] **Step 1: e2e que falham** em `e2e/avaliacao.spec.ts`:
  - `notaBaixaPedeDesculpas`: 2 estrelas → heading "Sentimos muito pelo que aconteceu.", legenda "O que podemos melhorar?", checkbox "Quero que a clínica me ligue sobre isso" visível; `esperarTelaAcessivel`.
  - `notaAltaAgradece`: 5 estrelas → heading "Que bom que você gostou!", legenda "O que foi bom?", checkbox de ligação com `toHaveCount(0)`; "Obrigado!" mostra link "Ver histórico".
  - Ajustar `pacienteAvaliaEContaMais`, `notaEDetalhesFuncionamSemJavaScript`, `recepcaoVePedidoDeContatoELiga`, `baixaPlanilhaSemTelefone`: usar "2 estrelas: Ruim" onde marcam ligação e trocar o heading "Quer contar mais?" pelo novo.
- [ ] **Step 2:** `pnpm test:e2e e2e/avaliacao.spec.ts` → FAIL nos novos.
- [ ] **Step 3:** Implementar:
  - Página da nota lê `searchParams.refazer === "1"` (via `lerTexto`): usa `consultaParaRefazer` no lugar de `consultaParaNota`, redireciona para `/historico` se `null`, e põe `<input type="hidden" name="refazer" value="sim">`.
  - `darNotaAction`: com `refazer=sim` chama `refazerNota`; sucesso com nota → `/inicio/avaliar/${id}/mais`; sucesso dispensando → `/historico?avaliacao=refeita`; erro → `/historico`.
  - `/mais`: título/legenda pelo `ehNotaBaixa(avaliacao.nota)`; checkbox de ligação só em nota baixa; o resto igual. Metadata title "Conte mais".
  - `/obrigado`: `BotaoLink href="/historico" variante="secundario"` "Ver histórico" depois de "Voltar para o início".
- [ ] **Step 4:** `pnpm test:e2e e2e/avaliacao.spec.ts` → PASS (reexecutar só os que falharem por falta de memória, ver memória `avaliacao-da-consulta`).
- [ ] **Step 5:** Commit `feat: tailor follow-up screen to the rating`.

### Task 4: Histórico com avaliação, detalhe e exclusão

**Files:**
- Move: `src/app/(paciente)/historico/page.tsx` e `loading.tsx` → `src/app/(paciente)/historico/(com-carregamento)/`
- Create: `src/app/(paciente)/historico/[id]/page.tsx`, `src/app/(paciente)/historico/[id]/excluir/page.tsx`
- Modify: `src/features/avaliacoes/actions.ts`
- Create: `e2e/historico.spec.ts`

**Interfaces:**
- Consumes: `avaliacoesNoHistorico`, `minhaAvaliacao`, `excluirAvaliacao`, `rotuloDaNota`, `ROTULO_DO_TEMA`, `idDaRota`-equivalente (reusar o schema de `inicio/avaliar/contexto.ts`; mover `idDaRota` para receber o destino do redirect: `idDaRota(params, voltarPara: "/inicio" | "/historico")`).
- Produces: `excluirAvaliacaoAction(formData: FormData): Promise<void>` → redireciona para `/historico?avaliacao=excluida` (também em `nada_para_excluir`), erro → `/historico`.

Cópia das telas (o dono revisa depois):
- Lista, abaixo da situação: "Sua avaliação: {rotuloDaNota}" + link "Ver minha avaliação"; dispensada: "Você preferiu não avaliar." + link "Ver minha avaliação"; sem avaliação e `podeAvaliar`: link "Avaliar esta consulta" → `/inicio/avaliar/[id]`.
- Aviso no topo com `?avaliacao=excluida`: "Avaliação excluída." / `?avaliacao=refeita`: "Avaliação enviada." (`role="status"`, igual ao do Início).
- `/historico/[id]`: h1 "Sua avaliação", data por extenso, nota (ou "Você preferiu não avaliar."), temas em lista, comentário (ou "O texto foi apagado depois de 12 meses."), "Você pediu para a clínica ligar." quando `querContato`. Botões: "Enviar de novo" (`/inicio/avaliar/[id]?refazer=1`, só se `podeAvaliar`), "Excluir avaliação" (variante `perigo`, → `/excluir`), "Voltar para o histórico". Sem avaliação → redirect `/historico`.
- `/historico/[id]/excluir`: h1 "Excluir sua avaliação?", texto "A clínica não vai mais ver o que você respondeu.", form com botão "Sim, excluir" (variante `perigo`) e link "Não, voltar".

- [ ] **Step 1: e2e que falham** em `e2e/historico.spec.ts` (`prepararBanco({ comConsultas: true, comAvaliacao: true })`):
  - `mostraAvaliacaoNoHistorico`: Antônia avalia 2 estrelas com tema "Atendimento" → Histórico mostra "Sua avaliação: 2 estrelas: Ruim"; "Ver minha avaliação" abre detalhe com "Atendimento"; `esperarTelaAcessivel`.
  - `excluiAvaliacao`: detalhe → "Excluir avaliação" → "Sim, excluir" → URL `/historico?avaliacao=excluida`, status "Avaliação excluída.", cartão mostra "Avaliar esta consulta".
  - `enviaDeNovo`: detalhe → "Enviar de novo" → 5 estrelas → "Que bom que você gostou!" → "Não, obrigado" → "Ver histórico" → "Sua avaliação: 5 estrelas: Muito boa".
  - `responsavelNaoVeAvaliacaoDoPaciente`: Antônia avalia; Ana entra → Histórico sem "Sua avaliação", com "Avaliar esta consulta".
  - `excluirFuncionaSemJavaScript`: contexto com `javaScriptEnabled: false` (mesmo padrão de `notaEDetalhesFuncionamSemJavaScript`) faz a exclusão inteira.
  - `rotaDeOutraConsultaVoltaAoHistorico`: `/historico/id-que-nao-existe` e `/historico/id-que-nao-existe/excluir` → `**/historico`.
- [ ] **Step 2:** `pnpm test:e2e e2e/historico.spec.ts` → FAIL.
- [ ] **Step 3:** Implementar. A lista faz `historico()` e depois `avaliacoesNoHistorico(session, consultas)`; o cartão de cada consulta vira um componente local `CartaoDaConsulta` para receber as próximas linhas que o dono vai pedir.
- [ ] **Step 4:** `pnpm test:e2e e2e/historico.spec.ts e2e/paciente.spec.ts` → PASS.
- [ ] **Step 5:** Commit `feat: show, redo and delete feedback from history`.

### Task 5: Verificação final

- [ ] `pnpm typecheck` → sem erros. `pnpm lint` → sem erros. `pnpm test` → tudo verde.
- [ ] `pnpm test:e2e e2e/avaliacao.spec.ts e2e/historico.spec.ts e2e/paciente.spec.ts e2e/lgpd.spec.ts` → verde.
- [ ] Commit de ajustes, se houver: `fix: ...`.
