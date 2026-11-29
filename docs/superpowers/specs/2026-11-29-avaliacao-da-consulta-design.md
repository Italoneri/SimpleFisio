# SimpleFisio: avaliação da consulta

Data: 2026-11-29. Pedido da Fisioterapia da UCB, decidido com o dono do projeto antes da entrega.

**Vocabulário:** "dono do projeto" é quem decide; "construtor" é quem implementa; **"responsável" é só o familiar ou cuidador do paciente**, como em `2026-11-27-ajustes-apos-conversa-com-a-clinica-design.md` (seção 6). **"Pessoa"** é quem responde: o paciente ou um dos responsáveis dele.

Este spec não contradiz nenhum anterior. Ele só acrescenta e muda a página de privacidade (seção 7.4), que hoje diz que o app não guarda "nada sobre sua saúde".

## 0. Leia antes de começar

- **`AGENTS.md`**: o Next.js deste projeto (16.x) tem mudanças incompatíveis. Antes de escrever código, leia o guia relevante em `node_modules/next/dist/docs/`. Neste trabalho, os mais importantes são as rotas dinâmicas (`[id]`), Server Actions com `redirect`, Route Handlers (o CSV da seção 6.4) e `loading.tsx`.
- Leia também o `README.md` e os specs de 2026-11-27 e 2026-11-28.
- Crie a branch `feat/avaliacao-da-consulta` a partir de `feat/ajustes-usabilidade`. Faça **um commit por etapa** (seção 9), com mensagens em inglês no padrão `type: descricao em minuscula`. Não faça push, merge nem PR: o dono do projeto cuida disso.
- Siga o padrão do repositório: **escreva primeiro o plano** em `docs/superpowers/plans/2026-11-29-avaliacao-da-consulta.md`, com todos os textos de tela novos (seção 8) na versão final, para o dono do projeto revisar. Só depois implemente, etapa por etapa.
- Cada etapa termina com `pnpm lint && pnpm typecheck && pnpm test` passando. Rode `pnpm db:test:prepare` depois da migration e `pnpm test:e2e` ao fim das etapas que mudam telas.
- **Ambiente local:** o Docker Desktop precisa estar aberto. Depois rode `pnpm db:up`, confira se há migrations pendentes com `pnpm exec prisma migrate status` (se houver, rode `pnpm db:deploy` e `pnpm exec prisma generate`) e só então `pnpm dev`.
- Regras que **não mudam**:
  - do paciente, guardamos só nome e celular, mais os responsáveis. A avaliação é o primeiro conteúdo escrito pela própria pessoa: trate o comentário como dado pessoal (seção 7);
  - o telefone completo nunca vai para log nem para auditoria (`maskPhoneForLog`), e **o texto do comentário também não**;
  - fuso `America/Sao_Paulo`;
  - letra grande, botões de pelo menos 56 px com texto, uma ação principal por tela e confirmação em página própria (sem pop-up);
  - os formulários do paciente funcionam sem JavaScript (Server Actions);
  - mensagem sem link e **nenhum push novo**: a avaliação só aparece quando a pessoa abre o aplicativo;
  - tudo que o usuário lê fica em português do Brasil e em linguagem simples.
- **Sem dependência nova.**

## 1. Resumo das decisões

| # | Decisão |
|---|---|
| 1 | Depois que a consulta termina, o Início mostra um cartão "Como foi sua consulta…?" com o botão "Avaliar a consulta". |
| 2 | A nota vai de 1 a 5 estrelas. Cada estrela é um botão grande **com o nome da nota** ("Muito ruim" … "Muito boa"). **Um toque já grava a nota.** |
| 3 | Depois da nota, a página opcional "Quer contar mais?" tem temas para marcar, um comentário de até 500 caracteres e a caixa "Quero que a clínica me ligue sobre isso". |
| 4 | **Uma avaliação por pessoa e por consulta**: uma do paciente e uma de cada responsável, seja quantos forem (até `MAX_RESPONSAVEIS`). A avó responde do celular dela, e a filha, que a levou, responde do celular dela. |
| 5 | Cada pessoa vê **no máximo um pedido de avaliação por semana** para cada paciente, e cada consulta só pode ser avaliada até 7 dias depois de terminar. |
| 6 | O cartão aparece para toda consulta que já terminou e não é falta nem cancelada (não depende de a recepção marcar "Realizada"). Não aparece se o paciente avisou "Não vou poder ir". |
| 7 | Na tela da recepção (`/admin/avaliacoes`), **o nome só aparece quando a pessoa pediu contato**. Nos outros casos aparece só "Paciente" ou "Responsável", com a data. |
| 8 | A recepção vê o resumo, os comentários e quem pediu contato (com "Já liguei"), e pode baixar uma planilha CSV **sem nomes nem telefones** para a coordenação da UCB. |
| 9 | Comentário com aviso para não escrever dados de saúde, apagado depois de 12 meses. Incluído no exportar, no anonimizar e no excluir da LGPD. A página de privacidade é atualizada. |
| 10 | A avaliação é **da consulta, não do estagiário**: o app não registra quem atendeu (decisão de 2026-11-27). Fica registrado como limitação para a UCB. |

## 2. Quem pode avaliar o quê

### 2.1 Quem é a pessoa

A sessão do paciente já tem `patientId` e `verifiedPhone` (`src/features/auth/sessao.ts`). A pessoa sai daí:

- `verifiedPhone` é o celular do paciente → **paciente**;
- `verifiedPhone` é o celular de um `PatientGuardian` desse paciente → **aquele responsável**;
- nenhum dos dois → não avalia. Na prática isso não acontece, porque `retirarAcessoDoNumero` já derruba a sessão, mas a regra recusa mesmo assim.

As duas condições não se sobrepõem, porque o responsável nunca tem o celular do próprio paciente. No celular que um casal divide, cada um escolhe quem é em "Quem é você?", e a sessão já aponta para o paciente certo. Quem entra pelo celular de outro responsável conta como esse responsável (risco já aceito em 2026-11-28, seção 4.1).

Crie uma função pura `quemResponde(paciente, guardians, verifiedPhone)` → `{ tipo: "PACIENTE" } | { tipo: "RESPONSAVEL"; guardianId } | null`, com teste table-driven.

### 2.2 Consulta que pode ser avaliada

Uma consulta pode ser avaliada pela pessoa quando:

- `endsAt <= agora` e `endsAt > agora - 7 dias` (`JANELA_DA_AVALIACAO_DIAS = 7`);
- `status` está em `AGENDADA`, `CONFIRMADA` ou `REALIZADA` (não `FALTOU` nem `CANCELADA`). Isso cobre a recepção que esquece de marcar a presença; se ela marca "Faltou" depois, o cartão some;
- `patientResponse` não é `NAO_VAI`;
- **essa pessoa** ainda não tem avaliação (nem dispensa, seção 3.3) para essa consulta.

### 2.3 No máximo um pedido por semana

Quem vai duas vezes por semana durante meses cansaria de responder toda vez. Por isso, o cartão **não aparece** se a pessoa já avaliou ou dispensou qualquer consulta **desse paciente** nos últimos 7 dias (`createdAt` da avaliação, não a data da consulta). Quando aparece, mostra a consulta mais recente que pode ser avaliada (seção 2.2).

A frequência é por pessoa. A avó avaliar não tira o pedido da filha, e vice-versa. Um responsável que acompanha dois pacientes vê o pedido de cada um ao trocar de pessoa.

Escreva as regras 2.2 e 2.3 como função pura (por exemplo, `consultaParaAvaliar(consultas, avaliacoesDaPessoa, agora)` em `src/features/avaliacoes/regras.ts`), com teste table-driven. Inclua estes casos:

- série de segunda e quinta: avaliou na segunda, então quinta não pergunta, e a segunda seguinte pergunta;
- consulta de 8 dias atrás: não pergunta;
- consulta de hoje que ainda não terminou: não pergunta;
- consulta marcada como `FALTOU`: não pergunta;
- consulta com `NAO_VAI`: não pergunta;
- o paciente já avaliou e o responsável ainda não: pergunta ao responsável;
- dispensou: conta como avaliou para a frequência.

## 3. Telas do paciente

### 3.1 Cartão no Início (`src/app/(paciente)/inicio/page.tsx`)

- A ordem fica assim: recado de suspensão, próxima consulta com "Vou comparecer"/"Não vou poder ir", **cartão da avaliação**, menu de baixo. O cartão entra **abaixo** da próxima consulta, porque saber quando voltar à clínica continua sendo o mais importante.
- O cartão tem o título "Como foi sua consulta?" (ou "Como foi a consulta de Maria?", quando a pessoa é responsável, com o mesmo `viaResponsavel` que a página já calcula), a data da consulta (`formatDiaPorExtenso`) e **um botão só**, "Avaliar a consulta", com `variante="secundario"`. A ação principal da tela continua sendo a da próxima consulta. Quando não há próxima consulta, o botão "Ligar para a clínica" continua sendo o principal.
- Use uma cor de borda diferente do cartão da consulta e do recado de perigo, para não parecer aviso. Respeite o contraste.
- A busca entra no `Promise.all` que a página já tem.

### 3.2 Página da nota: `/inicio/avaliar/[id]`

- Exige `requirePatient()` e confere a seção 2.2 no servidor. Se a consulta não pode ser avaliada por essa pessoa (é de outro paciente, já foi avaliada, venceu), redireciona para `/inicio` sem dizer o motivo.
- Mostra o título "Como foi sua consulta?" (ou a versão em terceira pessoa) e a data.
- **Cinco botões grandes, um embaixo do outro, do 5 para o 1** (a nota boa em cima, porque é a mais comum e fica mais perto do polegar). Cada um é um `<button type="submit" name="nota" value="n">` do mesmo formulário, o que funciona sem JavaScript. O conteúdo de cada botão:
  - as estrelas (★ preenchidas e ☆ vazias), com `aria-hidden="true"`;
  - o nome da nota em texto, que é o nome acessível. Por exemplo, "5 estrelas: Muito boa".
- As cores não são a única pista: o nome escrito diz a nota.
- Abaixo, o botão secundário **"Não quero avaliar"**, que grava a dispensa (seção 3.3) e volta para `/inicio` com a mensagem "Tudo bem. Não vamos perguntar sobre esta consulta.".
- Tocar uma nota grava a avaliação e leva para `/inicio/avaliar/[id]/mais`.
- **Corrida:** o mesmo toque duas vezes, ou duas abas, bate na restrição única do banco (seção 4). Trate o erro como "já avaliou" e siga para a página seguinte, sem mensagem de erro.

### 3.3 Dispensa

"Não quero avaliar" grava uma linha de avaliação com `rating` nulo. Ela conta para a regra de uma vez por semana (seção 2.3) e tira o cartão daquela consulta. A recepção não vê as dispensas em lugar nenhum, a não ser na taxa de resposta (seção 6.2).

### 3.4 Página "Quer contar mais?": `/inicio/avaliar/[id]/mais`

- Só abre para quem já deu a nota dessa consulta e ainda não mandou os detalhes (`detailsAt` nulo). Nos outros casos, redireciona para `/inicio`.
- Mostra:
  1. **"Sobre o que você quer falar?"** (opcional): caixas de marcar grandes, com o rótulo inteiro clicável: "Horário e espera", "Atendimento", "Recepção", "Orientações e exercícios", "Acesso ao prédio", "Outro assunto";
  2. **"Quer escrever alguma coisa?"** (opcional): um `<textarea>` de até 500 caracteres, com `maxLength` no HTML e validação no servidor (zod). Logo acima do campo, sempre visível, fica o aviso: "Não escreva informações sobre sua saúde. Para falar do seu tratamento, ligue para a clínica.". O contador de caracteres que faltam fica com `aria-live="polite"` e só funciona com JavaScript; sem ele, vale o `maxLength`;
  3. a caixa **"Quero que a clínica me ligue sobre isso"**;
  4. o botão principal **"Enviar"** e o botão secundário **"Não, obrigado"**, que leva a `/inicio/avaliar/[id]/obrigado` sem gravar nada.
- "Enviar" sem nada marcado e sem texto funciona como "Não, obrigado", sem erro.
- O comentário é guardado sem espaços nas pontas, como texto simples, e mostrado sempre escapado (o React já faz isso). Nunca vai para o log.
- Os detalhes só podem ser enviados **uma vez**. Não há edição depois.

### 3.5 Página "Obrigado": `/inicio/avaliar/[id]/obrigado`

- Mostra "Obrigado! A clínica vai ler o que você respondeu.".
- Se a pessoa marcou "Quero que a clínica me ligue", acrescenta "A recepção vai ligar para você.". Para um responsável, o número é o dele, e isso já fica claro na tela da recepção (seção 6.3).
- Tem o botão "Voltar para o início".

### 3.6 Carregando

As rotas novas ficam dentro de `inicio/` e herdam o `loading.tsx` que já existe lá. Confira se ele cobre as rotas novas; se não cobrir, acrescente.

## 4. Banco

Uma migration nova (`…_avaliacao_da_consulta`):

```prisma
enum FeedbackTopic {
  HORARIO_E_ESPERA
  ATENDIMENTO
  RECEPCAO
  ORIENTACOES
  ACESSO
  OUTRO
}

enum FeedbackRespondent {
  PACIENTE
  RESPONSAVEL
}

/// Avaliação de uma consulta por uma pessoa: o paciente ou um dos responsáveis.
/// Uma por pessoa e por consulta. `rating` nulo quer dizer "Não quero avaliar".
model AppointmentFeedback {
  id             String             @id @default(cuid())
  appointmentId  String
  /// Repetido da consulta para as buscas por paciente (frequência, LGPD).
  patientId      String
  respondent     FeedbackRespondent
  /// "paciente" ou o id do PatientGuardian. Garante uma avaliação por pessoa mesmo depois que o
  /// responsável for removido (guardianId vira nulo, a chave fica).
  respondentKey  String
  guardianId     String?
  /// 1 a 5 (CHECK na migration). Nulo = dispensou.
  rating         Int?
  topics         FeedbackTopic[]
  /// Até 500 caracteres. Apagado depois de MESES_DO_COMENTARIO e ao anonimizar.
  comment        String?            @db.VarChar(500)
  wantsContact   Boolean            @default(false)
  /// Quando a pessoa mandou "Quer contar mais?" (ou nulo, se não mandou).
  detailsAt      DateTime?          @db.Timestamptz(3)
  commentErasedAt DateTime?         @db.Timestamptz(3)
  calledAt       DateTime?          @db.Timestamptz(3)
  calledById     String?
  createdAt      DateTime           @default(now()) @db.Timestamptz(3)

  appointment Appointment      @relation(fields: [appointmentId], references: [id], onDelete: Cascade)
  patient     Patient          @relation(fields: [patientId], references: [id], onDelete: Cascade)
  guardian    PatientGuardian? @relation(fields: [guardianId], references: [id], onDelete: SetNull)
  calledBy    User?            @relation("CalledFeedbacks", fields: [calledById], references: [id], onDelete: SetNull)

  @@unique([appointmentId, respondentKey])
  @@index([patientId, respondentKey, createdAt])
  @@index([createdAt])
  @@index([wantsContact, calledAt])
}
```

- Acrescente `CHECK (rating IS NULL OR rating BETWEEN 1 AND 5)` à mão na migration.
- **Por que `respondentKey` e não `@@unique([appointmentId, guardianId])`:** no Postgres, nulos não colidem numa restrição única, e o paciente (com `guardianId` nulo) poderia ter duas avaliações. Além disso, remover um responsável zera o `guardianId`, e a chave precisa continuar a mesma.
- Atualize o comentário do topo do `schema.prisma`: avaliações são conteúdo escrito pela pessoa, com retenção (seção 7.3).
- Os nomes ficam em inglês no banco e em português no domínio, como no resto do schema.

## 5. Domínio: `src/features/avaliacoes/`

- `regras.ts`: `quemResponde`, `consultaParaAvaliar`, os nomes das notas e dos temas, e as constantes `JANELA_DA_AVALIACAO_DIAS = 7`, `LIMITE_DO_COMENTARIO = 500` e `MESES_DO_COMENTARIO = 12`. Tudo puro, com testes.
- `avaliacoes.ts`:
  - `avaliacaoPendente(session, agora)`: a consulta do cartão do Início, ou `null`;
  - `darNota(session, appointmentId, nota | null, agora)`, em que `null` é a dispensa: confere a seção 2.2 dentro de uma transação e trata a violação da restrição única como "já avaliou";
  - `contarMais(session, appointmentId, { temas, comentario, querContato }, agora)`;
  - `registrarLigacaoDaAvaliacao(actor, feedbackId, agora)`, no mesmo padrão de `registrarLigacao` em `src/features/suspensao/avisos.ts` (só atualiza se `calledAt` for nulo);
  - as consultas da tela da recepção e o CSV (seção 6);
  - `apagarComentariosAntigos(agora)` (seção 7.3).
- `actions.ts`: Server Actions finas, que começam com `requirePatient()` ou `requireStaff(["ADMIN"])`.
- As regras de negócio recusam o perfil errado mesmo quando chamadas direto (padrão do RF01).
- **Log:** `logger.info("avaliacao.nota", { appointmentId, respondent, nota })`. Nunca registre o comentário nem o telefone.
- **Auditoria** (só para ações da equipe, como hoje): `avaliacao.ligou` e `avaliacao.exportar` (com o período e a quantidade de linhas). A resposta do paciente não vai para a auditoria, do mesmo jeito que "Vou comparecer" não vai.

## 6. Tela da recepção: `/admin/avaliacoes`

### 6.1 Menu

Entra o item "Avaliações" em `NavEquipe` (`MENU`), depois de "Lembretes".

### 6.2 Resumo do período

- O período vem por GET (`desde` e `ate`, com dia local) e o padrão é **os últimos 30 dias**. Ele vale para a data da **consulta**, não da resposta.
- Na tela aparecem:
  - a **média** com uma casa decimal ("4,6 de 5"), a média dos pacientes e a dos responsáveis ("Pacientes: 4,7 · Responsáveis: 4,4") e a quantidade de notas;
  - a **distribuição**: uma linha por nota, com o texto e a quantidade ("5 estrelas, Muito boa: 18"). Se houver barra, ela é só enfeite, e o número está sempre escrito;
  - a **taxa de resposta**: "12 de 40 consultas tiveram pelo menos uma avaliação". O total conta as consultas do período que podiam ser avaliadas (não `FALTOU` nem `CANCELADA`). As dispensas não entram como avaliação;
  - os **temas mais marcados**, com a quantidade de cada um.
- A média conta cada pessoa: uma consulta avaliada pela avó e pela filha soma duas notas. A tela diz isso numa linha de ajuda ("Cada pessoa que respondeu conta uma vez.").
- Uma avaliação cuja consulta foi marcada como `FALTOU` ou `CANCELADA` depois **sai do resumo**, mas continua na lista com a etiqueta "Consulta marcada como falta" (ou "cancelada").

### 6.3 "Pediram contato"

- A seção fica no topo, antes do resumo, e mostra só as avaliações com `wantsContact = true` e `calledAt` nulo, das mais antigas para as mais novas. Elas aparecem em qualquer período.
- Cada item mostra:
  - quem respondeu, com o nome e o celular. Para um responsável: "Ana (responsável por Maria)", com o celular de Ana. Para o paciente: o nome e o celular dele. Se o responsável foi removido depois, aparece "Responsável removido", com o celular do paciente;
  - o dia da consulta, a nota, os temas e o comentário;
  - o botão "Já liguei".
- Depois de "Já liguei", o item sai da seção e, na lista da seção 6.4, aparece "Ligou em 29/11 (Fulana)".
- Para a tela da recepção no celular, use `.tabela-empilhada` ou cartões.

### 6.4 Comentários

- A lista mostra as avaliações do período que têm nota ou detalhes, das mais novas para as mais antigas, paginadas de 20 em 20 (como em `/admin/pacientes`).
- Cada linha mostra o dia e a hora da consulta, **"Paciente" ou "Responsável" (sem nome)**, a nota, os temas, o comentário ("Comentário apagado" quando `commentErasedAt` estiver preenchido) e a etiqueta de falta ou cancelada, se houver.
- **O nome só aparece na seção 6.3.** Assim as pessoas ficam mais à vontade para criticar. Numa clínica pequena, o dia e a hora ainda permitem adivinhar quem foi; isso é aceito.

### 6.5 Baixar planilha (CSV)

- Fica no Route Handler `src/app/(equipe)/admin/avaliacoes/exportar/route.ts`, no mesmo padrão de `admin/pacientes/[id]/exportar/route.ts` (`requireStaff(["ADMIN"])`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`), e usa o mesmo período da tela.
- As colunas são: `data_da_consulta` (DD/MM/AAAA), `hora`, `quem_respondeu` (Paciente/Responsável), `nota`, `temas` (separados por " | "), `comentario`, `pediu_contato` (Sim/Não), `situacao_da_consulta`.
- **Sem nome, telefone nem id**, nem de paciente nem de responsável. As dispensas não entram.
- O arquivo é UTF-8 com BOM e usa `;` como separador, para o Excel em português abrir certo, com as aspas escapadas.
- **Injeção de fórmula:** toda célula de texto que começa com `=`, `+`, `-`, `@`, tabulação ou retorno de carro ganha um `'` na frente. Faça um teste unitário disso.
- Registre `avaliacao.exportar` na auditoria.
- Na tela, abaixo do botão, fica a ajuda: "A planilha não tem nomes nem telefones. O comentário pode ter algo que identifique a pessoa: compartilhe só com quem precisa.".

## 7. LGPD

### 7.1 Exportar (`exportarPaciente` em `src/features/pacientes/lgpd.ts`)

Acrescente `avaliacoes`: o dia da consulta, `quemRespondeu` (paciente ou o nome do responsável, ou "responsável removido"), a nota, os temas, o comentário, se pediu contato e a data da resposta. Use o mesmo `LIMITE_DA_EXPORTACAO`. Inclua as dispensas, porque são dado da pessoa.

### 7.2 Anonimizar, excluir e remover responsável

- **Anonimizar** (`anonimizarPaciente`): na mesma transação, `comment = null`, `commentErasedAt = agora`, `wantsContact = false` e `guardianId = null`. A nota, os temas e `respondent` ficam, para a estatística, no mesmo espírito das consultas que a função já mantém.
- **Excluir** (`excluirPaciente`): as avaliações saem em cascata com o paciente e as consultas. Confirme no teste.
- **Remover um responsável:** as avaliações dele ficam, com `guardianId` nulo. Elas falam da consulta do paciente e já aparecem sem nome. Na seção 6.3, ficam como "Responsável removido".

### 7.3 Retenção do comentário

- `apagarComentariosAntigos(agora)` zera `comment` e preenche `commentErasedAt` nas avaliações com `createdAt` de mais de `MESES_DO_COMENTARIO` (12) meses.
- Ela roda na mesma rota de cron que já existe (`src/app/api/cron/lembretes/route.ts`), depois de `executarJob()`, e **uma falha nela não derruba os lembretes** (try/catch e log). É idempotente.
- A nota e os temas ficam.

### 7.4 Página de privacidade (`src/app/(paciente)/privacidade/page.tsx`)

- Em "O que a clínica guarda sobre você", acrescente o item: "as avaliações das consultas, se você quiser responder: a nota, os assuntos marcados e o que você escrever.".
- O texto "Também não guardamos nada sobre sua saúde, seu tratamento ou seus exames." passa a ser: "Não pedimos nada sobre sua saúde, seu tratamento ou seus exames. Se você escrever algo na avaliação, o texto é apagado depois de 12 meses.".
- O e2e da página de privacidade é atualizado.

## 8. Textos (rascunho: o plano traz a versão final para o dono do projeto revisar)

| Onde | Paciente | Responsável |
|---|---|---|
| Título do cartão e da página | "Como foi sua consulta?" | "Como foi a consulta de {primeiro nome}?" |
| Data | "{Quinta-feira, 20 de novembro}" | igual |
| Botão do cartão | "Avaliar a consulta" | igual |
| Notas | "5 estrelas: Muito boa", "4 estrelas: Boa", "3 estrelas: Mais ou menos", "2 estrelas: Ruim", "1 estrela: Muito ruim" | igual |
| Dispensar | "Não quero avaliar" → "Tudo bem. Não vamos perguntar sobre esta consulta." | igual |
| Detalhes | "Quer contar mais?" · "Sobre o que você quer falar?" · "Quer escrever alguma coisa?" | igual |
| Aviso do comentário | "Não escreva informações sobre sua saúde. Para falar do seu tratamento, ligue para a clínica." | "…sobre a saúde de {primeiro nome}. Para falar do tratamento, ligue para a clínica." |
| Contato | "Quero que a clínica me ligue sobre isso" | igual |
| Botões | "Enviar" · "Não, obrigado" | igual |
| Obrigado | "Obrigado! A clínica vai ler o que você respondeu." (+ "A recepção vai ligar para você.") | igual |

## 9. Etapas e commits

| Etapa | Conteúdo | Commit sugerido |
|---|---|---|
| 1 | Migration + `regras.ts` (quem responde, consulta para avaliar, uma vez por semana) + `avaliacoes.ts` com `darNota` e `contarMais` + testes | `feat: store appointment feedback per person` |
| 2 | LGPD: exportar, anonimizar, excluir, retenção no cron e página de privacidade (seção 7) | `feat: cover feedback in privacy tools` |
| 3 | Telas do paciente: cartão no Início, nota, "Quer contar mais?" e "Obrigado" (seção 3) | `feat: ask patients how the appointment went` |
| 4 | `/admin/avaliacoes`: resumo, "Pediram contato" com "Já liguei", comentários e menu (seção 6.1 a 6.4) | `feat: show appointment feedback to reception` |
| 5 | CSV para a coordenação (seção 6.5) | `feat: export feedback as csv` |
| 6 | Documentação: README ("Decisões que vale conhecer", com a limitação do estagiário), `docs/requisitos.md` (novo **RF04 — Avaliação da consulta**, com código e testes, e a ligação com o ODS 3) | `docs: document appointment feedback` |

A LGPD (etapa 2) vem antes das telas para que nenhum commit tenha avaliações gravadas sem cobertura de exportar e excluir.

## 10. Testes

**Unidade (table-driven):** `quemResponde`, `consultaParaAvaliar` (todos os casos da seção 2.3), os nomes das notas e o escape do CSV (aspas, `;`, quebra de linha, injeção de fórmula).

**Integração (banco de teste):**

- O paciente e dois responsáveis avaliam a mesma consulta: são três linhas, e uma segunda nota da mesma pessoa é recusada sem erro visível.
- A corrida: duas chamadas simultâneas de `darNota` da mesma pessoa gravam uma linha só.
- Uma consulta de outro paciente, uma consulta vencida (8 dias), uma `FALTOU` e uma `NAO_VAI` são recusadas.
- `contarMais` só funciona uma vez e só depois da nota. Um comentário com mais de 500 caracteres é recusado.
- Uma sessão de responsável removido não avalia.
- O exportar traz as avaliações. O anonimizar apaga o comentário e mantém a nota. O excluir apaga tudo. Remover um responsável mantém as avaliações com `guardianId` nulo.
- `apagarComentariosAntigos` apaga só os comentários de mais de 12 meses e é idempotente.
- O resumo: a média conta cada pessoa, uma consulta `FALTOU` sai da média, e a taxa de resposta ignora as dispensas.
- `registrarLigacaoDaAvaliacao` recusa quem não é ADMIN e não sobrescreve um `calledAt`.

**Ponta a ponta (360 px, axe em todas as telas novas):**

- A paciente avalia com 5 estrelas, marca "Horário e espera", escreve um comentário, pede contato e vê "Obrigado". O cartão some do Início dela.
- No mesmo cenário, o celular da responsável ainda vê o cartão "Como foi a consulta de Maria?" e avalia também.
- "Não quero avaliar" tira o cartão.
- A nota funciona **com o JavaScript desligado**.
- A recepção vê o item em "Pediram contato" com o nome e o celular de quem respondeu, aperta "Já liguei" e o item sai. Na lista de comentários, o nome não aparece.
- O download do CSV tem o cabeçalho certo e nenhum telefone.

## 11. Fora do escopo

- Push ou lembrete pedindo avaliação.
- Avaliação por estagiário ou por profissional (o app não registra quem atendeu).
- Editar ou apagar a própria avaliação pelo aplicativo. Para isso, a pessoa fala com a recepção, que usa as ferramentas de LGPD.
- Responder ao comentário pelo aplicativo. A resposta é por telefone, com "Já liguei".
- Gráficos com biblioteca. O resumo é feito de números escritos e, no máximo, barras em CSS.
- A tela de auditoria continua adiada (spec de 2026-11-28, seção 7).

## 12. Decisões tomadas por padrão (confirmar no plano)

O dono do projeto aprovou a proposta. Onde havia mais de uma opção, este spec escolheu a seguinte; mude no plano se for o caso:

- **Comentário livre:** fica, com aviso, limite de 500 caracteres e apagado depois de **12 meses**.
- **Quando aparece:** em toda consulta que terminou e não é falta nem cancelada, sem depender de "Realizada".
- **Frequência:** no máximo um pedido por semana, por pessoa e por paciente, com janela de 7 dias.
- **Identificação:** o nome só aparece quando a pessoa pede contato.
- **Quem lê:** a recepção pelo painel, mais o CSV sem nomes para a coordenação da UCB.

## 13. Critérios de aceite

- [ ] Depois de uma consulta, o paciente vê "Como foi sua consulta?" no Início, abaixo da próxima consulta, e avalia com um toque.
- [ ] Os responsáveis veem "Como foi a consulta de {nome}?", e cada um avalia a mesma consulta separadamente, além do paciente.
- [ ] Ninguém recebe mais de um pedido por semana para o mesmo paciente, e consultas com mais de 7 dias não pedem avaliação.
- [ ] "Quer contar mais?" é opcional, tem temas, comentário de até 500 caracteres com o aviso de saúde, e a caixa de contato.
- [ ] A nota funciona sem JavaScript, todas as telas novas passam no axe e nenhuma é mais larga que 360 px.
- [ ] `/admin/avaliacoes` mostra o resumo, a lista "Pediram contato" com "Já liguei" e os comentários sem nome.
- [ ] O CSV abre certo no Excel, sem nomes nem telefones, e com proteção contra fórmula.
- [ ] O exportar, o anonimizar e o excluir da LGPD cobrem as avaliações, os comentários com mais de 12 meses são apagados e a página de privacidade foi atualizada.
- [ ] O README e o `docs/requisitos.md` explicam o recurso e a limitação de não avaliar o estagiário.
- [ ] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` passam.
