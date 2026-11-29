# Avaliação da consulta: plano de implementação

> **Para agentes:** use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans e siga tarefa por tarefa. Passos com checkbox (`- [ ]`).

**Objetivo:** aplicar `docs/superpowers/specs/2026-11-29-avaliacao-da-consulta-design.md`: depois da consulta, o paciente e cada responsável avaliam com uma nota de 1 a 5 e, se quiserem, contam mais; a recepção vê o resumo, quem pediu contato e os comentários sem nome, e baixa um CSV sem nomes para a coordenação da UCB.

**Arquitetura:** mesmo desenho de hoje (Next 16 App Router, Server Actions, Prisma 7 + Postgres, regras em `src/features/*` com `Result`, borda HTTP em `src/features/auth/http.ts`). Uma tabela nova, `AppointmentFeedback`, com uma linha por pessoa e por consulta, garantida por `@@unique([appointmentId, respondentKey])`. As regras de quem responde, de quando perguntar e do resumo são funções puras em `src/features/avaliacoes/regras.ts`; o lado do paciente fica em `avaliacoes.ts` e o da recepção em `recepcao.ts`. Cada tarefa é **uma etapa da seção 9 do spec e um commit**.

**Tecnologia:** Next 16.4, React 19.3, Prisma 7.10 (`@prisma/adapter-pg`), Zod 4, Vitest (ambiente `node`, só `src/**/*.test.ts`, integração em `simplefisio_test`), Playwright + axe. Sem dependência nova.

**Spec:** `docs/superpowers/specs/2026-11-29-avaliacao-da-consulta-design.md` (não contradiz os anteriores; só muda a página de privacidade).

## Restrições globais

- Antes de escrever código de Next, ler em `node_modules/next/dist/docs/01-app/`: `03-api-reference/03-file-conventions/dynamic-routes.md` (`params` é `Promise`), `03-api-reference/03-file-conventions/route.md` e `01-getting-started/15-route-handlers.md` (CSV), `01-getting-started/07-mutating-data.md` (Server Action com `redirect`), `03-api-reference/03-file-conventions/loading.md`.
- Branch `feat/avaliacao-da-consulta`, criada a partir de `feat/ajustes-usabilidade` (este plano é o primeiro commit dela). Um commit por tarefa, em inglês, `type: descricao em minuscula`, com as mensagens da seção 9 do spec. Sem push, merge nem PR.
- Fim de cada tarefa: `pnpm lint && pnpm typecheck && pnpm test`. Depois da migration: `pnpm db:test:prepare`. Tarefas 2 a 5 também: `pnpm test:e2e`.
- Ambiente local: Docker Desktop aberto → `pnpm db:up` → `pnpm exec prisma migrate status` (pendente? `pnpm db:deploy && pnpm exec prisma generate`) → `pnpm dev`.
- Do paciente: só nome e celular (+ responsáveis). Telefone completo **e texto do comentário** nunca em log nem auditoria. Fuso `America/Sao_Paulo`.
- Telas do paciente: letra grande, botões de pelo menos 56 px com texto (`classesBotao`, nunca `compacto`), uma ação principal por tela, sem pop-up. A página da nota funciona sem JavaScript.
- Nenhum push novo e nenhum lembrete pedindo avaliação.
- `/admin/auditoria` não muda (spec de 2026-11-28, seção 7).
- Textos de tela: exatamente os da seção "Textos" abaixo.

## Foco de revisão

Situações que o spec implica, que nenhum teste "natural" cobre e que mais podem machucar alguém. Cada uma tem teste na tarefa dona:

1. **Comentário de 500 letras com quebras de linha.** O navegador conta a quebra como 1 no `maxLength`, mas envia `\r\n` (2). Sem normalizar, o servidor recusa um texto que a tela deixou escrever. `normalizarComentario` troca `\r\n` por `\n` antes de medir. Teste unitário na Tarefa 1.
2. **Toque duplo em "Enviar" em "Quer contar mais?".** Duas chamadas de `contarMais` ao mesmo tempo gravam uma vez só, e o segundo envio não sobrescreve o primeiro. Teste de integração na Tarefa 1.
3. **Comentário só com espaços e nada marcado.** Funciona como "Não, obrigado": nada é gravado e não aparece "Comentário: " vazio para a recepção. Teste de integração na Tarefa 1.
4. **Consulta às 22h no último dia do período.** Em UTC ela cai no dia seguinte; o período é por dia local, então ela entra no resumo e no CSV. Teste de integração na Tarefa 4.
5. **Período inválido ou invertido na URL** (`?desde=2026-13-45`, `desde` depois de `ate`). Vira o padrão (últimos 30 dias) ou é desinvertido, nunca erro 500 nem lista vazia sem motivo. Teste unitário na Tarefa 4.

---

## Decisões que o spec deixou para o plano

- **Lado da recepção em arquivo próprio.** O spec põe tudo em `avaliacoes.ts`; o plano separa `avaliacoes.ts` (paciente: pendente, nota, detalhes, retenção) de `recepcao.ts` (resumo, pediram contato, respostas, "Já liguei", CSV) e `csv.ts` (montagem pura). Cada arquivo fica com uma responsabilidade.
- **Página da nota sem `FormularioDeAcao`.** São cinco botões de envio mais "Não quero avaliar" no mesmo `<form action={darNotaAction}>`, um Server Component, para funcionar sem JavaScript. Os botões usam `name="nota"` e `value` de `"1"` a `"5"` ou `"dispensar"`.
- **"Quer contar mais?" usa `FormularioDeAcao`**, como os outros formulários do paciente, para mostrar o erro do comentário longo e o "Enviando…". O contador de letras é um componente cliente filho.
- **Mensagem da dispensa.** `darNotaAction` redireciona para `/inicio?avaliacao=dispensada`, e o Início mostra o recado com `role="status"`. Nada fica guardado.
- **Detalhes vazios não gravam.** "Enviar" sem tema, sem texto (depois de `normalizarComentario`) e sem contato devolve `ok("vazio")` e leva a "Obrigado", como "Não, obrigado". `detailsAt` continua nulo.
- **`commentErasedAt` só onde havia comentário.** Ao anonimizar e na retenção, só as linhas com `comment` não nulo ganham `commentErasedAt`. Assim a recepção não vê "Comentário apagado" em quem nunca escreveu. As duas operações ficam idempotentes.
- **Taxa de resposta.** O total é o de consultas do período que **já poderiam ter sido avaliadas**: `endsAt <= agora`, status fora de `FALTOU`/`CANCELADA` e `patientResponse` diferente de `NAO_VAI`. O spec só citava os status; sem o resto, as consultas de hoje à tarde e as de quem avisou que não ia baixariam a taxa sem motivo.
- **Período.** `desde` e `ate` são dias locais inclusivos. Padrão: `ate` = hoje, `desde` = hoje − 29 (30 dias contando hoje). Dia inválido cai no padrão daquele campo; `desde > ate` troca os dois. O fim em UTC é `deLocalParaUtc(somarDias(ate, 1), "00:00")`.
- **Ordem das listas.** "Pediram contato": `createdAt` crescente (quem espera há mais tempo primeiro), até 100. "Respostas": `createdAt` decrescente, 20 por página.
- **CSV.** Toda célula vai entre aspas (aspas internas dobradas), linhas separadas por `\r\n`, BOM `﻿`, separador `;`, até 5000 linhas (`LIMITE_DO_CSV`). `hora` no formato `14:30` (`horaLocal`), `situacao_da_consulta` com `ROTULO_DO_STATUS`.
- **Resposta do cron.** Passa a ser `{ ...resumoDoJob, comentariosApagados: number | null }`; `null` quando a limpeza falhou (já registrada no log).
- **Cenário de e2e determinístico.** As consultas passadas de `e2e/cenario.ts` hoje ficam a 7 dias, bem na borda da janela: dependendo da hora em que o teste roda, o cartão da avaliação apareceria. Elas passam para 8 dias (`em(-8, …)`), e uma bandeira nova, `--avaliacao`, cria o caso da avaliação (ver Tarefa 3).
- **Nome da nota.** Visível: as estrelas (`aria-hidden`) e o nome ("Muito boa"). O prefixo "5 estrelas: " fica em `sr-only`, então o nome acessível é "5 estrelas: Muito boa" e contém o texto visível (WCAG 2.5.3).

## Textos (versão final para revisão do dono do projeto)

`{nome}` é o primeiro nome do paciente. A coluna "Responsável" só aparece quando muda.

### Paciente

| Onde | Paciente | Responsável |
|---|---|---|
| Cartão no Início: título | Como foi sua consulta? | Como foi a consulta de {nome}? |
| Cartão: data | {Quinta-feira, 20 de novembro} (`formatDiaPorExtenso`) | igual |
| Cartão: botão (secundário) | Avaliar a consulta | igual |
| Página da nota: `<title>` | Avaliar a consulta | igual |
| Página da nota: título e data | iguais aos do cartão | igual |
| Página da nota: instrução | Toque em uma nota. | igual |
| Botões da nota (de cima para baixo) | ★★★★★ Muito boa · ★★★★☆ Boa · ★★★☆☆ Mais ou menos · ★★☆☆☆ Ruim · ★☆☆☆☆ Muito ruim | igual |
| Nome acessível de cada nota | 5 estrelas: Muito boa · 4 estrelas: Boa · 3 estrelas: Mais ou menos · 2 estrelas: Ruim · 1 estrela: Muito ruim | igual |
| Dispensar (secundário) | Não quero avaliar | igual |
| Recado no Início depois de dispensar | Tudo bem. Não vamos perguntar sobre esta consulta. | igual |
| "Quer contar mais?": `<title>` e título | Quer contar mais? | igual |
| Temas: legenda | Sobre o que você quer falar? | igual |
| Temas: caixas | Horário e espera · Atendimento · Recepção · Orientações e exercícios · Acesso ao prédio · Outro assunto | igual |
| Comentário: rótulo | Quer escrever alguma coisa? | igual |
| Comentário: aviso (acima do campo) | Não escreva informações sobre sua saúde. Para falar do seu tratamento, ligue para a clínica. | Não escreva informações sobre a saúde de {nome}. Para falar do tratamento, ligue para a clínica. |
| Contador (só com JavaScript) | Ainda cabem {n} letras. · Ainda cabe 1 letra. · Não cabem mais letras. | igual |
| Contato: caixa | Quero que a clínica me ligue sobre isso | igual |
| Botões | Enviar (enviando: Enviando…) · Não, obrigado | igual |
| Erro do comentário longo | O texto pode ter até 500 letras. Apague um pouco e envie de novo. | igual |
| "Obrigado": `<title>` | Obrigado | igual |
| "Obrigado": título e texto | **Obrigado!** A clínica vai ler o que você respondeu. | igual |
| "Obrigado": se pediu contato | A recepção vai ligar para você. | igual |
| "Obrigado": botão | Voltar para o início | igual |

### Privacidade (`/privacidade`)

- Novo item em "O que a clínica guarda sobre você": "as avaliações das consultas, se você quiser responder: a nota, os assuntos marcados e o que você escrever."
- "Também não guardamos nada sobre sua saúde, seu tratamento ou seus exames." passa a ser "Não pedimos nada sobre sua saúde, seu tratamento ou seus exames. Se você escrever algo na avaliação, o texto é apagado depois de 12 meses."

### Recepção (`/admin/avaliacoes`)

| Onde | Texto |
|---|---|
| Menu e `<title>` | Avaliações |
| Título | Avaliações das consultas |
| Período | rótulos "De" e "Até", botão "Mostrar" |
| Seção 1: título | Pediram contato ({n}) |
| Seção 1: vazia | Ninguém está esperando ligação. |
| Seção 1: quem (paciente) | {nome do paciente} · {celular} |
| Seção 1: quem (responsável) | {Ana} (responsável por {Maria}) · {celular de Ana} |
| Seção 1: quem (responsável removido) | Responsável removido (paciente: {Maria}) · {celular do paciente ou "Sem celular"} |
| Seção 1: consulta | Consulta de {sex., 20/11} às {14h} |
| Nota, em qualquer lista | Nota {4}: {Boa} |
| Temas, em qualquer lista | Assuntos: {Horário e espera, Recepção} |
| Comentário, em qualquer lista | "{texto}" · Sem comentário · Comentário apagado |
| Seção 1: botão | Já liguei (enviando: Registrando…) |
| Seção 2: título | Resumo do período |
| Seção 2: média | Média: {4,6} de 5 ({18} notas) |
| Seção 2: por grupo | Pacientes: {4,7} · Responsáveis: {4,4} (grupo sem nota: "—") |
| Seção 2: ajuda | Cada pessoa que respondeu conta uma vez. |
| Seção 2: distribuição | {5} estrelas, {Muito boa}: {18} (1 estrela no singular) |
| Seção 2: taxa | {12} de {40} consultas tiveram pelo menos uma avaliação. |
| Seção 2: temas | Assuntos mais marcados · {Horário e espera}: {5} |
| Seção 2: vazia | Nenhuma nota neste período. |
| Seção 3: título | Respostas ({n}) |
| Seção 3: quem | Paciente · Responsável |
| Seção 3: etiquetas | Consulta marcada como falta · Consulta marcada como cancelada |
| Seção 3: ligação | Ligou em {29/11} ({Fulana}) |
| Seção 3: vazia | Nenhuma resposta neste período. |
| CSV: botão | Baixar planilha (CSV) |
| CSV: ajuda | A planilha não tem nomes nem telefones. O comentário pode ter algo que identifique a pessoa: compartilhe só com quem precisa. |

---

### Tarefa 1: Banco e regras da avaliação

Etapa 1 do spec (seções 2, 3.3, 4 e 5).

**Arquivos:**
- Modificar: `prisma/schema.prisma` (enums, modelo, relações inversas em `Patient`, `Appointment`, `PatientGuardian` e `User`, comentário do topo)
- Criar: `prisma/migrations/20261129120000_avaliacao_da_consulta/migration.sql`
- Modificar: `src/test/db.ts` (`"AppointmentFeedback"` em `TABELAS`, antes de `"Appointment"`)
- Criar: `src/features/avaliacoes/regras.ts`, `src/features/avaliacoes/regras.test.ts`
- Criar: `src/features/avaliacoes/avaliacoes.ts`, `src/features/avaliacoes/avaliacoes.int.test.ts`

**Interfaces:**
- Produz (`regras.ts`, tudo puro):
  - `JANELA_DA_AVALIACAO_DIAS = 7`, `LIMITE_DO_COMENTARIO = 500`, `MESES_DO_COMENTARIO = 12`
  - `type Nota = 1 | 2 | 3 | 4 | 5`; `NOTAS: readonly Nota[]` = `[5, 4, 3, 2, 1]`; `ehNota(n: number | null): n is Nota`
  - `NOME_DA_NOTA: Record<Nota, string>`; `rotuloDaNota(nota: Nota): string` ("5 estrelas: Muito boa", "1 estrela: Muito ruim")
  - `TEMAS: readonly FeedbackTopic[]` (na ordem da tela); `ROTULO_DO_TEMA: Record<FeedbackTopic, string>`
  - `type Pessoa = { tipo: "PACIENTE" } | { tipo: "RESPONSAVEL"; guardianId: string }`
  - `quemResponde(paciente: { phone: string | null }, guardians: readonly { id: string; phone: string }[], verifiedPhone: string): Pessoa | null`
  - `chaveDaPessoa(pessoa: Pessoa): string` (`"paciente"` ou o `guardianId`)
  - `type ConsultaAvaliavel = { id: string; startsAt: Date; endsAt: Date; status: AppointmentStatus; patientResponse: PatientResponse | null }`
  - `type RespostaDaPessoa = { appointmentId: string; createdAt: Date }`
  - `podeSerAvaliada(consulta: ConsultaAvaliavel, respostas: readonly RespostaDaPessoa[], agora: Date): boolean` (seção 2.2)
  - `consultaParaAvaliar<C extends ConsultaAvaliavel>(consultas: readonly C[], respostas: readonly RespostaDaPessoa[], agora: Date): C | null` (2.2 + 2.3: a mais recente por `endsAt`)
  - `normalizarComentario(texto: string): string | null` (`\r\n`→`\n`, `trim`, vazio → `null`)
- Produz (`avaliacoes.ts`):
  - `avaliacaoPendente(session: PatientSession, agora?: Date): Promise<{ appointmentId: string; startsAt: Date } | null>`
  - `consultaParaNota(session: PatientSession, appointmentId: string, agora?: Date): Promise<{ id: string; startsAt: Date } | null>` (a página da nota usa)
  - `darNota(session: PatientSession, appointmentId: string, nota: Nota | null, agora?: Date): Promise<Result<"gravada" | "ja_respondida", "nao_pode_avaliar">>`
  - `type Detalhes = { temas: FeedbackTopic[]; comentario: string; querContato: boolean }`
  - `contarMais(session: PatientSession, appointmentId: string, detalhes: Detalhes, agora?: Date): Promise<Result<"gravados" | "vazio", "nao_pode_detalhar" | "comentario_longo">>`
  - `avaliacaoParaDetalhar(session: PatientSession, appointmentId: string): Promise<{ startsAt: Date } | null>` (nota dada, `detailsAt` nulo)
  - `respostaDaPessoa(session: PatientSession, appointmentId: string): Promise<{ wantsContact: boolean } | null>`

- [ ] **Passo 1: schema e migration**

  Copiar o modelo e os enums da seção 4 do spec. Relações inversas: `Patient.feedbacks`, `Appointment.feedbacks`, `PatientGuardian.feedbacks`, `User.calledFeedbacks` (`@relation("CalledFeedbacks")`). No comentário do topo do schema, acrescentar: "As avaliações (`AppointmentFeedback`) são o único conteúdo escrito pela pessoa: o comentário é apagado depois de 12 meses e ao anonimizar." Gerar com `pnpm exec prisma migrate dev --create-only --name avaliacao_da_consulta`, renomear a pasta para `20261129120000_avaliacao_da_consulta` e acrescentar no fim do SQL:

  ```sql
  ALTER TABLE "AppointmentFeedback"
    ADD CONSTRAINT "AppointmentFeedback_rating_check" CHECK ("rating" IS NULL OR "rating" BETWEEN 1 AND 5);
  ```

  Rodar `pnpm db:deploy && pnpm exec prisma generate && pnpm db:test:prepare`. Esperado: `prisma migrate status` sem pendências nos dois bancos.

- [ ] **Passo 2: testes das regras (`regras.test.ts`, table-driven)**

  Agora fixo: `AGORA = 2026-12-03T18:00:00Z` (quinta, 15h). Consulta de fábrica: `status: "REALIZADA"`, `patientResponse: null`, 50 min.

  - `quemResponde`: celular do paciente → `{ tipo: "PACIENTE" }`; celular do responsável `g2` → `{ tipo: "RESPONSAVEL", guardianId: "g2" }`; outro celular → `null`; paciente sem celular e celular de `g1` → responsável `g1`.
  - `rotuloDaNota`: `5` → `"5 estrelas: Muito boa"`, `1` → `"1 estrela: Muito ruim"`.
  - `consultaParaAvaliar`, com os casos da seção 2.3 do spec, cada um com o `id` esperado ou `null`:
    - segunda (dia 30/11) e quinta (03/12, terminou às 14h50): resposta na segunda com `createdAt` 30/11 → `null`; a mesma série com a segunda seguinte (07/12) e `agora` 07/12 18h → a de 07/12;
    - consulta que terminou há 8 dias → `null`; há 6 dias e 23 h → ela;
    - consulta de hoje às 16h (ainda não terminou) → `null`;
    - `status: "FALTOU"` → `null`; `"CANCELADA"` → `null`; `"AGENDADA"` que já terminou → ela;
    - `patientResponse: "NAO_VAI"` → `null`;
    - a pessoa respondeu ontem a consulta mais recente, e há outra mais antiga sem resposta dentro da janela → `null` (a resposta recente segura a frequência);
    - dispensa conta: resposta com `createdAt` de ontem (seja nota ou dispensa, a regra só vê `RespostaDaPessoa`) → `null`.
  - `normalizarComentario`: `"  oi  "` → `"oi"`; `"   "` → `null`; `"a\r\nb"` → `"a\nb"`; um texto de 250 `"a\r\n"` tem `length` 500 depois de normalizar.

- [ ] **Passo 3: rodar e ver falhar**

  `pnpm vitest run src/features/avaliacoes/regras.test.ts` → falha por módulo inexistente.

- [ ] **Passo 4: implementar `regras.ts`** com as assinaturas acima. `podeSerAvaliada`: `endsAt <= agora`, `endsAt > agora − 7 dias`, status em `AGENDADA | CONFIRMADA | REALIZADA`, `patientResponse !== "NAO_VAI"`, sem resposta com o mesmo `appointmentId`. `consultaParaAvaliar`: `null` se alguma resposta tem `createdAt > agora − 7 dias`; senão a de maior `endsAt` entre as que `podeSerAvaliada`.

- [ ] **Passo 5: rodar e ver passar** (mesmo comando).

- [ ] **Passo 6: testes de integração (`avaliacoes.int.test.ts`)**

  Cenário: `resetDb`, `criarConfiguracoes`, admin, Maria (`+5562900000001`) com responsáveis Ana (`+5562900000031`) e Beto (`+5562900000032`), consulta da Maria criada direto no banco terminando 1 h antes de `AGORA`. Sessões montadas à mão como `PatientSession` (`{ kind: "PATIENT", sessionId: "s", patientId, verifiedPhone }`).

  - `criaUmaLinhaPorPessoa`: Maria, Ana e Beto dão nota → 3 linhas com `respondentKey` `"paciente"`, `anaId`, `betoId`; a segunda nota de Ana devolve `ok("ja_respondida")` e a nota dela continua a primeira.
  - `gravaUmaVezEmNotasSimultaneas`: `Promise.all` de duas `darNota` de Ana → `count` 1 e os dois resultados `ok`.
  - `recusaConsultaQueNaoPodeSerAvaliada` (table-driven): consulta de outro paciente, terminou há 8 dias, `FALTOU`, `NAO_VAI`, ainda não terminou → `err("nao_pode_avaliar")` e nenhuma linha.
  - `recusaResponsavelRemovido`: apaga Ana do banco e chama `darNota` com a sessão dela → `err("nao_pode_avaliar")`.
  - `dispensaGravaNotaNula`: `darNota(..., null)` → linha com `rating` nulo; `avaliacaoPendente` da mesma pessoa → `null`.
  - `avaliacaoPendentePorPessoa`: depois da nota de Maria, `avaliacaoPendente` de Maria → `null` e de Ana → a consulta.
  - `contarMaisSoDepoisDaNotaEUmaVez`: sem nota → `err("nao_pode_detalhar")`; com nota → `ok("gravados")` com `topics`, `comment` normalizado, `wantsContact` e `detailsAt` gravados; segunda chamada → `err("nao_pode_detalhar")`; depois de dispensa → `err("nao_pode_detalhar")`.
  - `recusaComentarioLongo`: 501 letras → `err("comentario_longo")`; 500 letras com quebras `\r\n` → `ok("gravados")` (Foco 1).
  - `gravaDetalhesUmaVezEmEnviosSimultaneos` (Foco 2): `Promise.all` de duas `contarMais` com comentários diferentes → um `ok("gravados")`, um `err("nao_pode_detalhar")`, e o banco tem o comentário do que deu `ok`.
  - `detalhesVaziosNaoGravam` (Foco 3): temas `[]`, comentário `"   "`, `querContato: false` → `ok("vazio")`, `detailsAt` e `comment` nulos, e `avaliacaoParaDetalhar` ainda devolve a consulta.

- [ ] **Passo 7: rodar e ver falhar** — `pnpm vitest run src/features/avaliacoes/avaliacoes.int.test.ts`.

- [ ] **Passo 8: implementar `avaliacoes.ts`**

  - Toda função começa recusando `session.kind !== "PATIENT"`.
  - Uma função interna `pessoaDaSessao(tx, session)` busca o paciente (`phone`, `guardians { id, phone }`) e devolve `quemResponde(...)`.
  - `avaliacaoPendente`: consultas do paciente com `endsAt` entre `agora − 7 dias` e `agora` (`take` 20) e respostas da pessoa desse paciente (`patientId`, `respondentKey`, `createdAt > agora − 7 dias`; toda resposta a uma consulta da janela já cai nesse intervalo), depois `consultaParaAvaliar`.
  - `darNota`: dentro de `db.$transaction`, a pessoa, a consulta (com `patientId` da sessão), as respostas da pessoa a ela, `podeSerAvaliada`; então `create`. Fora da transação, `Prisma.PrismaClientKnownRequestError` com `code === "P2002"` (de `@/generated/prisma/client`) vira `ok("ja_respondida")`; uma resposta já existente encontrada na checagem também. Log: `logger.info("avaliacao.nota", { appointmentId, respondent, nota })` (nota `null` na dispensa), nunca telefone.
  - `contarMais`: `normalizarComentario`; mais de `LIMITE_DO_COMENTARIO` → `err("comentario_longo")`; tudo vazio → confere que existe nota sem detalhes e devolve `ok("vazio")`; senão `updateMany` com `where: { appointmentId, respondentKey, rating: { not: null }, detailsAt: null }`. `count === 0` → `err("nao_pode_detalhar")`. A condição no `where` é o que segura o envio duplo.

- [ ] **Passo 9: rodar e ver passar**, depois `pnpm lint && pnpm typecheck && pnpm test`.

- [ ] **Passo 10: commit**

  ```bash
  git add prisma src/test/db.ts src/features/avaliacoes
  git commit -m "feat: store appointment feedback per person"
  ```

---

### Tarefa 2: LGPD, retenção e privacidade

Etapa 2 do spec (seção 7).

**Arquivos:**
- Modificar: `src/features/avaliacoes/avaliacoes.ts` (+ `apagarComentariosAntigos`), `src/features/avaliacoes/regras.ts` (+ `limiteDosComentariosAntigos`)
- Modificar: `src/features/pacientes/lgpd.ts`, `src/features/pacientes/lgpd.int.test.ts`, `src/features/pacientes/responsaveis.int.test.ts`
- Modificar: `src/app/api/cron/lembretes/route.ts`, `src/app/api/cron/lembretes/route.int.test.ts`
- Modificar: `src/app/(paciente)/privacidade/page.tsx`, `e2e/paciente.spec.ts`

**Interfaces:**
- Consome: `darNota`, `contarMais` (Tarefa 1) para montar os cenários.
- Produz: `limiteDosComentariosAntigos(agora: Date): Date` (12 meses de calendário antes, em UTC); `apagarComentariosAntigos(agora?: Date): Promise<number>`; `ExportacaoPaciente.avaliacoes: { diaDaConsulta: string; quemRespondeu: string; nota: number | null; temas: FeedbackTopic[]; comentario: string | null; pediuContato: boolean; respondidaEm: string }[]`.

- [ ] **Passo 1: testes**

  - `regras.test.ts`: `limiteDosComentariosAntigos(2026-11-29T12:00Z)` → `2025-11-29T12:00Z`.
  - `lgpd.int.test.ts`, com a nota + comentário de Maria e de Ana e a dispensa de Beto:
    - `exportaAsAvaliacoes`: três itens, `quemRespondeu` `"paciente"`, `"Ana …"` (nome completo do responsável) e `"Beto …"`; a dispensa com `nota: null`; `diaDaConsulta` `AAAA-MM-DD` local.
    - `anonimizarApagaComentarioEMantemNota`: `comment` nulo e `commentErasedAt` preenchido só onde havia texto; `rating` e `topics` iguais; `wantsContact` falso; `guardianId` nulo.
    - `excluirApagaAsAvaliacoes`: `appointmentFeedback.count()` = 0.
  - `responsaveis.int.test.ts` → `removerResponsavelMantemAsAvaliacoes`: depois de `removerResponsavel` de Ana, a linha dela existe com `guardianId` nulo e `respondentKey` igual.
  - `avaliacoes.int.test.ts` → `apagaSoComentariosComMaisDe12Meses`: linhas com `createdAt` de 13 e de 11 meses; só a de 13 perde o comentário; segunda chamada devolve 0.
  - `route.int.test.ts`: a resposta de sucesso passa a ser `{ enviados: 0, semDestino: 0, falhas: 0, ignorados: 0, comentariosApagados: 0 }`.
  - `e2e/paciente.spec.ts` (privacidade): espera "as avaliações das consultas, se você quiser responder" e "o texto é apagado depois de 12 meses", e que "Também não guardamos nada sobre sua saúde" não aparece.

- [ ] **Passo 2: rodar e ver falhar** — `pnpm test`.

- [ ] **Passo 3: implementar**

  - `exportarPaciente`: `include` `feedbacks` com `appointment { startsAt }` e `guardian { name }`, `orderBy createdAt`, `take: LIMITE_DA_EXPORTACAO`. `quemRespondeu`: `"paciente"`, o nome do responsável, ou `"responsável removido"`.
  - `anonimizarPaciente`: na transação, **antes** de apagar os responsáveis, dois `updateMany` em `appointmentFeedback` do paciente: `{ comment: { not: null } }` → `comment: null, commentErasedAt: agora`; todos → `wantsContact: false, guardianId: null`.
  - `apagarComentariosAntigos`: `updateMany` com `comment: { not: null }`, `createdAt < limiteDosComentariosAntigos(agora)`; devolve `count`.
  - Cron: depois de `executarJob()`, `try` `apagarComentariosAntigos()`; no `catch`, `logger.error("avaliacao.reter", { erro: mensagemDoErro(erro) })` e `comentariosApagados: null`. Os lembretes nunca dependem disso.
  - Privacidade: os dois textos da seção "Textos".

- [ ] **Passo 4: rodar e ver passar** — `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`.

- [ ] **Passo 5: commit**

  ```bash
  git add src e2e/paciente.spec.ts
  git commit -m "feat: cover feedback in privacy tools"
  ```

---

### Tarefa 3: Telas do paciente

Etapa 3 do spec (seção 3).

**Arquivos:**
- Criar: `src/features/avaliacoes/actions.ts`
- Modificar: `src/app/(paciente)/inicio/page.tsx`
- Criar: `src/app/(paciente)/inicio/avaliar/[id]/page.tsx`, `.../[id]/mais/page.tsx`, `.../[id]/mais/ContadorDeLetras.tsx`, `.../[id]/obrigado/page.tsx`
- Modificar: `e2e/cenario.ts`, `e2e/apoio.ts`
- Criar: `e2e/avaliacao.spec.ts`

**Interfaces:**
- Consome: tudo de `avaliacoes.ts` e `regras.ts` (Tarefa 1).
- Produz (`actions.ts`, `"use server"`):
  - `darNotaAction(formData: FormData): Promise<void>`: lê `id` e `nota` (`"1"`…`"5"` ou `"dispensar"`) com zod; dados inválidos ou `err` → `redirect("/inicio")`; dispensa → `/inicio?avaliacao=dispensada`; nota → `/inicio/avaliar/{id}/mais`.
  - `contarMaisAction(anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario>`: `temas` com `textos()` e `z.array(z.enum(TEMAS))`, `comentario` com `texto()`, `querContato` = `formData.get("querContato") === "sim"`; `err("comentario_longo")` → `{ erro: <texto da seção Textos> }`; `err("nao_pode_detalhar")` → `/inicio`; `ok` → `/inicio/avaliar/{id}/obrigado`.
- Produz (e2e): bandeira `--avaliacao` em `cenario.ts`, que cria para a Antônia a responsável Ana Pereira (`+5562900000031`) e uma consulta `REALIZADA` de ontem às 14h; `Cenario.avaliacaoDaAntonia: string | null` (id dela); `prepararBanco({ comAvaliacao: true })`.

- [ ] **Passo 1: e2e (`e2e/avaliacao.spec.ts`)**, com `prepararBanco({ comConsultas: true, comAvaliacao: true })`; em todas as telas novas, `esperarSemViolacoesDeAcessibilidade`, `esperarBotoesGrandes` e `esperarSemRolagemLateral`:

  - `pacienteAvaliaEContaMais`: Antônia entra; a região "Como foi sua consulta?" aparece **depois** de "Sua próxima consulta" no DOM; toca "Avaliar a consulta" → os cinco botões na ordem `5 estrelas: Muito boa` … `1 estrela: Muito ruim`; toca o primeiro → "Quer contar mais?"; marca "Horário e espera", escreve "Demorou um pouco para chamar.", marca "Quero que a clínica me ligue sobre isso", "Enviar" → "Obrigado!" e "A recepção vai ligar para você."; "Voltar para o início" → a região "Como foi sua consulta?" não existe.
  - `responsavelAvaliaSeparado`: Antônia dá "5 estrelas: Muito boa" e toca "Não, obrigado"; `page.context().clearCookies()`; Ana (`62 90000-0031`) entra e vê "Como foi a consulta de Antônia?" e, em "Quer contar mais?", o aviso "Não escreva informações sobre a saúde de Antônia."; avalia com "3 estrelas: Mais ou menos" e "Não, obrigado" → "Obrigado!" sem "A recepção vai ligar".
  - `naoQueroAvaliarTiraOCartao`: "Avaliar a consulta" → "Não quero avaliar" → no Início, o `status` "Tudo bem. Não vamos perguntar sobre esta consulta." e nenhuma região "Como foi sua consulta?".
  - `notaFuncionaSemJavaScript`: entra com JS; abre `browser.newContext({ javaScriptEnabled: false, storageState: await page.context().storageState() })`; nessa aba vai a `/inicio/avaliar/{avaliacaoDaAntonia}`, toca "4 estrelas: Boa" e chega a "Quer contar mais?".
  - `rotaDeOutraConsultaVoltaAoInicio`: `/inicio/avaliar/id-que-nao-existe` → `/inicio`.

- [ ] **Passo 2: rodar e ver falhar** — `pnpm exec playwright test e2e/avaliacao.spec.ts`.

- [ ] **Passo 3: cenário** — em `cenario.ts`, as duas consultas passadas de 7 dias passam para `em(-8, …)`; `--avaliacao` chama uma função `criarAvaliavel(adminId, antoniaId)`; `apoio.ts` ganha a bandeira e o campo do `Cenario`.

- [ ] **Passo 4: telas**

  - Início: `avaliacaoPendente(session)` entra no `Promise.all`. O cartão é uma `<section aria-labelledby>` com `border-4 border-borda bg-superficie` (diferente de `border-primaria-forte` e `border-perigo`), título, data e `BotaoLink variante="secundario"` para `/inicio/avaliar/{id}`. Fica depois do bloco da próxima consulta (ou do "Você não tem consulta marcada") e antes do menu. A página recebe `searchParams` (`PageProps<"/inicio">`) e mostra o recado da dispensa quando `avaliacao === "dispensada"`, no estilo do `MENSAGEM_DA_RESPOSTA`.
  - `/inicio/avaliar/[id]`: `requirePatient()`, `consultaParaNota` (nulo → `redirect("/inicio")`), `viaResponsavel` calculado como no Início. `<form action={darNotaAction}>` com `<input type="hidden" name="id">`, os cinco `<button type="submit" name="nota" value="n" className={classesBotao("secundario")}>` (estrelas `★`/`☆` em `<span aria-hidden="true">`, prefixo em `sr-only`) e "Não quero avaliar" com `value="dispensar"` e `variante="secundario"`.
  - `/inicio/avaliar/[id]/mais`: `avaliacaoParaDetalhar` (nulo → `/inicio`). `FormularioDeAcao acao={contarMaisAction} rotuloDoBotao="Enviar" rotuloEnviando="Enviando…"` com `fieldset`/`legend` dos temas (`<label>` envolvendo o `<input type="checkbox" name="temas" value={tema}>`, altura mínima de 56 px), aviso como `<p id>` ligado ao `textarea` por `aria-describedby`, `textarea name="comentario" maxLength={LIMITE_DO_COMENTARIO}`, `ContadorDeLetras` (cliente, `aria-live="polite"`, lê o campo pelo `id`), caixa `name="querContato" value="sim"`. Abaixo, `BotaoLink variante="secundario"` "Não, obrigado" para `/obrigado`.
  - `/inicio/avaliar/[id]/obrigado`: `respostaDaPessoa` (nulo → `/inicio`); textos da seção "Textos"; `BotaoLink` "Voltar para o início".
  - `loading.tsx`: o de `inicio/` já cobre as rotas filhas; confirmar no e2e (a tela carrega sem erro) e não criar outro.

- [ ] **Passo 5: rodar e ver passar** — `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`.

- [ ] **Passo 6: commit**

  ```bash
  git add src e2e
  git commit -m "feat: ask patients how the appointment went"
  ```

---

### Tarefa 4: Tela da recepção

Etapa 4 do spec (seções 6.1 a 6.4).

**Arquivos:**
- Modificar: `src/features/avaliacoes/regras.ts` (+ período e resumo), `regras.test.ts`
- Criar: `src/features/avaliacoes/recepcao.ts`, `src/features/avaliacoes/recepcao.int.test.ts`
- Modificar: `src/features/avaliacoes/actions.ts` (+ `jaLigueiAvaliacaoAction`)
- Criar: `src/app/(equipe)/admin/avaliacoes/page.tsx`
- Modificar: `src/components/NavEquipe.tsx` (`{ href: "/admin/avaliacoes", rotulo: "Avaliações" }` depois de "Lembretes")
- Modificar: `e2e/avaliacao.spec.ts`

**Interfaces:**
- Produz (`regras.ts`):
  - `type PeriodoDasAvaliacoes = { desde: string; ate: string; inicio: Date; fim: Date }`
  - `lerPeriodoDasAvaliacoes(desde: string | string[] | undefined, ate: string | string[] | undefined, agora: Date): PeriodoDasAvaliacoes`
  - `type NotaDoResumo = { rating: Nota; respondent: FeedbackRespondent; topics: FeedbackTopic[] }`
  - `type Resumo = { total: number; media: number | null; mediaPacientes: number | null; mediaResponsaveis: number | null; distribuicao: { nota: Nota; quantidade: number }[]; temas: { tema: FeedbackTopic; quantidade: number }[] }` (distribuição de 5 a 1, sempre as cinco; temas com quantidade > 0, do mais marcado ao menos, empate pela ordem de `TEMAS`)
  - `resumirAvaliacoes(notas: readonly NotaDoResumo[]): Resumo`
  - `formatarMedia(media: number): string` (`4.62` → `"4,6"`)
- Produz (`recepcao.ts`):
  - `resumoDoPeriodo(periodo: PeriodoDasAvaliacoes, agora?: Date): Promise<Resumo & { consultas: number; avaliadas: number }>`
  - `pediramContato(): Promise<PedidoDeContato[]>`, com `PedidoDeContato = { id: string; quem: string; telefone: string | null; startsAt: Date; nota: Nota | null; temas: FeedbackTopic[]; comentario: string | null }` (`quem` já com o texto da seção "Textos")
  - `respostasDoPeriodo(periodo: PeriodoDasAvaliacoes, pagina: number): Promise<{ itens: RespostaDaRecepcao[]; total: number; paginas: number }>`, com `RespostaDaRecepcao = { id: string; startsAt: Date; respondent: FeedbackRespondent; nota: Nota | null; temas: FeedbackTopic[]; comentario: string | null; comentarioApagado: boolean; situacao: "FALTOU" | "CANCELADA" | null; ligouEm: Date | null; ligouQuem: string | null }` — **sem nome nem telefone**
  - `registrarLigacaoDaAvaliacao(actor: Ator, feedbackId: string, agora?: Date): Promise<Result<void, "proibido" | "nao_encontrado">>`
- Produz (`actions.ts`): `jaLigueiAvaliacaoAction(anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario>` (lê `feedbackId`, `revalidatePath("/admin/avaliacoes")`).

- [ ] **Passo 1: testes**

  - `regras.test.ts` → `lerPeriodoDasAvaliacoes` (agora 2026-11-29 15h local), table-driven: sem parâmetros → `2026-10-31` a `2026-11-29`; `desde=2026-13-45` → `desde` padrão; `desde=2026-11-20&ate=2026-11-10` → `2026-11-10` a `2026-11-20`; `["a","b"]` → padrão; `fim` de `ate=2026-11-29` é `2026-11-30T03:00:00Z` (Foco 5).
  - `regras.test.ts` → `resumirAvaliacoes`: notas `[5 P, 4 P, 3 R]` → `total` 3, `media` 4, `mediaPacientes` 4,5, `mediaResponsaveis` 3, distribuição `5:1, 4:1, 3:1, 2:0, 1:0`; lista vazia → `media` nula e distribuição toda 0; temas contados e ordenados. `formatarMedia(4.65)` → `"4,7"` e `formatarMedia(4)` → `"4,0"`.
  - `recepcao.int.test.ts`:
    - `mediaContaCadaPessoa`: a mesma consulta com nota 5 da paciente e 3 da responsável → `total` 2, `media` 4.
    - `consultaMarcadaComoFaltaSaiDoResumo`: nota numa consulta que depois vira `FALTOU` → fora do resumo e em `respostasDoPeriodo` com `situacao: "FALTOU"`.
    - `taxaIgnoraDispensas`: três consultas passadas, uma com nota, uma só com dispensa, uma sem nada → `consultas` 3, `avaliadas` 1.
    - `consultaAs22hDoUltimoDiaEntra` (Foco 4): consulta em `deLocalParaUtc(ate, "22:00")` com nota → entra em `resumoDoPeriodo` e em `respostasDoPeriodo`.
    - `pediramContatoMostraQuemRespondeu`: paciente → nome e celular dela; responsável → `"Ana Pereira (responsável por Antônia)"` e o celular de Ana; responsável removido → `"Responsável removido (paciente: Antônia)"` e o celular da paciente.
    - `respostasNaoTrazemNome`: nenhum campo de `RespostaDaRecepcao` contém o nome nem o telefone (verificar `JSON.stringify`); dispensas não aparecem.
    - `registrarLigacaoRecusaQuemNaoEAdmin` e `naoSobrescreveLigacao`: `role` falso (cast de teste, como em `avisos.int.test.ts`) → `err("proibido")`; segunda ligação de outro admin mantém `calledAt` e `calledById` da primeira; auditoria `avaliacao.ligou` só uma vez, `entityType: "AppointmentFeedback"`, sem telefone nem comentário em `details`.
  - `e2e/avaliacao.spec.ts` → `recepcaoVePedidoDeContatoELiga`: depois do fluxo da paciente com contato, `page.context().clearCookies()`, `entrarComoEquipe(page, "admin@teste.local")`, menu "Avaliações" → em "Pediram contato" aparecem "Antônia Pereira" e "(62) 90000-0002"; "Já liguei" → o item sai; em "Respostas", aparece "Ligou em" e o nome "Antônia" não aparece dentro da seção. Axe, sem rolagem lateral e `esperarTabelasSemRolagem`.

- [ ] **Passo 2: rodar e ver falhar** — `pnpm test` e `pnpm exec playwright test e2e/avaliacao.spec.ts`.

- [ ] **Passo 3: implementar**

  - `resumoDoPeriodo`: notas com `rating` não nulo e `appointment` com `startsAt` em `[inicio, fim)` e status fora de `FALTOU`/`CANCELADA` (`take` 10000), depois `resumirAvaliacoes`; `consultas` e `avaliadas` com `count` nas consultas do período que já poderiam ter sido avaliadas (ver "Decisões"), `avaliadas` com `feedbacks: { some: { rating: { not: null } } }`.
  - `pediramContato`: `wantsContact: true, calledAt: null`, `orderBy createdAt asc`, `take` 100, `include` paciente (`name`, `phone`), `guardian` (`name`, `phone`) e `appointment.startsAt`.
  - `respostasDoPeriodo`: `rating: { not: null }`, período pela consulta, `orderBy [{ createdAt: "desc" }, { id: "desc" }]`, `skip/take` 20, `select` sem nenhum campo de pessoa além de `calledBy.name`.
  - `registrarLigacaoDaAvaliacao`: mesmo padrão de `registrarLigacao` em `src/features/suspensao/avisos.ts`, com `where: { id, wantsContact: true, calledAt: null }` no `updateMany` e auditoria `avaliacao.ligou` só quando `count === 1`.
  - Página: `requireStaff(["ADMIN"])`; formulário GET com dois `<input type="date">` (`desde`, `ate`) e "Mostrar"; seções na ordem "Pediram contato" (cartões, com `FormularioDeAcao compacto` "Já liguei"), "Resumo do período" (números escritos; barra opcional só decorativa), "Respostas" (`.tabela-empilhada` com `data-rotulo`, paginação como em `/admin/pacientes` mantendo `desde` e `ate` nos links).

- [ ] **Passo 4: rodar e ver passar** — `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`.

- [ ] **Passo 5: commit**

  ```bash
  git add src e2e/avaliacao.spec.ts
  git commit -m "feat: show appointment feedback to reception"
  ```

---

### Tarefa 5: CSV para a coordenação

Etapa 5 do spec (seção 6.5).

**Arquivos:**
- Criar: `src/features/avaliacoes/csv.ts`, `src/features/avaliacoes/csv.test.ts`
- Modificar: `src/features/avaliacoes/recepcao.ts` (+ `exportarAvaliacoes`), `recepcao.int.test.ts`
- Criar: `src/app/(equipe)/admin/avaliacoes/exportar/route.ts`
- Modificar: `src/app/(equipe)/admin/avaliacoes/page.tsx` (link de download e ajuda), `e2e/avaliacao.spec.ts`

**Interfaces:**
- Produz (`csv.ts`, puro):
  - `CABECALHO_DO_CSV = ["data_da_consulta", "hora", "quem_respondeu", "nota", "temas", "comentario", "pediu_contato", "situacao_da_consulta"] as const`
  - `type LinhaDoCsv = { startsAt: Date; respondent: FeedbackRespondent; nota: Nota; temas: FeedbackTopic[]; comentario: string | null; pediuContato: boolean; status: AppointmentStatus }`
  - `celulaDoCsv(valor: string): string` (proteção de fórmula + aspas)
  - `montarCsv(linhas: readonly LinhaDoCsv[]): string`
- Produz (`recepcao.ts`): `exportarAvaliacoes(actor: Ator, periodo: PeriodoDasAvaliacoes): Promise<Result<string, "proibido">>`; `LIMITE_DO_CSV = 5000`.

- [ ] **Passo 1: testes**

  - `csv.test.ts`, table-driven em `celulaDoCsv`: `"ok"` → `"\"ok\""`; `"diz \"oi\""` → `"\"diz \"\"oi\"\"\""`; `"a;b"` → `"\"a;b\""`; `"linha1\nlinha2"` fica entre aspas, sem mudar; `"=SOMA(A1)"` → `"\"'=SOMA(A1)\""`; o mesmo para `+`, `-`, `@`, `"\t"` e `"\r"` no começo.
  - `csv.test.ts` → `montarCsv`: começa com `﻿`; primeira linha é o cabeçalho separado por `;`; uma linha com consulta `2026-11-20T17:30Z` → `"20/11/2026"`, `"14:30"`, `"Paciente"`, `"5"`, `"Horário e espera | Recepção"`, comentário, `"Sim"`, `"Realizada"`; linhas separadas por `\r\n`.
  - `recepcao.int.test.ts` → `exportarSemNomesNemTelefones`: o CSV não contém o nome nem os dígitos do celular da paciente nem da responsável, não tem as dispensas, e a auditoria `avaliacao.exportar` tem `{ desde, ate, linhas }`; `role` falso → `err("proibido")`.
  - `e2e/avaliacao.spec.ts` → `baixaPlanilhaSemTelefone`: na tela da recepção, `page.waitForEvent("download")` ao clicar "Baixar planilha (CSV)"; o arquivo começa com o BOM e o cabeçalho e não contém `90000`.

- [ ] **Passo 2: rodar e ver falhar.**

- [ ] **Passo 3: implementar** — `celulaDoCsv` antepõe `'` quando o primeiro caractere é `=`, `+`, `-`, `@`, `\t` ou `\r`, depois dobra as aspas e envolve em aspas. A rota segue `admin/pacientes/[id]/exportar/route.ts`: `requireStaff(["ADMIN"])`, `lerPeriodoDasAvaliacoes` com os `searchParams` da `request.nextUrl`, `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment; filename="avaliacoes-{desde}-a-{ate}.csv"`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`. Na tela, `<a href="/admin/avaliacoes/exportar?desde=…&ate=…" download>` com `classesBotaoPequeno()` e a ajuda da seção "Textos" logo abaixo.

- [ ] **Passo 4: rodar e ver passar** — `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`.

- [ ] **Passo 5: commit**

  ```bash
  git add src e2e/avaliacao.spec.ts
  git commit -m "feat: export feedback as csv"
  ```

---

### Tarefa 6: Documentação

Etapa 6 do spec.

**Arquivos:**
- Modificar: `README.md` ("Decisões que vale conhecer" e, se listar as pastas, "Como o código está organizado")
- Modificar: `docs/requisitos.md`

- [ ] **Passo 1: README** — em "Decisões que vale conhecer", um item sobre a avaliação: uma por pessoa e por consulta, no máximo um pedido por semana, nome só para quem pede contato, CSV sem nomes, comentário apagado em 12 meses, e a limitação: **a avaliação é da consulta, não do estagiário**, porque o app não registra quem atendeu (decisão de 2026-11-27). Em "Como o código está organizado", a pasta `src/features/avaliacoes/`.

- [ ] **Passo 2: `docs/requisitos.md`** — novo **RF04 — Avaliação da consulta**, depois do RF03 e no mesmo formato dele, com os arquivos (`src/features/avaliacoes/*`, as rotas novas) e os testes (`regras.test.ts`, `csv.test.ts`, `avaliacoes.int.test.ts`, `recepcao.int.test.ts`, `e2e/avaliacao.spec.ts`), a ligação com o ODS 3 (a clínica-escola ouve quem atende e melhora o cuidado) e a limitação do estagiário. Em RNF01, citar a retenção do comentário e a cobertura nas ferramentas de LGPD.

- [ ] **Passo 3: conferir tudo** — `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`, e os critérios de aceite da seção 13 do spec, um por um.

- [ ] **Passo 4: commit**

  ```bash
  git add README.md docs/requisitos.md
  git commit -m "docs: document appointment feedback"
  ```
