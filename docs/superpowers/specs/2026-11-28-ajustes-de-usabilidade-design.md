# SimpleFisio: ajustes de usabilidade do painel da equipe

Data: 2026-11-28. Decidido com o dono do projeto depois de ele usar o painel no localhost.

**Vocabulário:** "dono do projeto" é quem decide; "construtor" é quem implementa; **"responsável" é só o familiar ou cuidador do paciente**, como em `2026-11-27-ajustes-apos-conversa-com-a-clinica-design.md` (seção 6).

Onde este documento contradiz `2026-11-16-codigo-de-acesso-do-paciente-design.md` ou o spec de 2026-11-27, vale este, e os outros devem ser atualizados (etapa 6).

## 0. Leia antes de começar

- **`AGENTS.md`**: o Next.js deste projeto (16.x) tem mudanças incompatíveis. Antes de escrever código, leia o guia relevante em `node_modules/next/dist/docs/`. Neste trabalho, os mais importantes são `useRouter`/`router.replace` com `scroll`, `useSearchParams`, `loading.tsx`, prefetch e cache.
- Leia também `README.md` e os specs de 2026-11-16 e 2026-11-27.
- Crie a branch `feat/ajustes-usabilidade` a partir de `feat/ajustes-clinica`. Faça **um commit por etapa** (seção 8), com mensagens em inglês no padrão `type: descricao em minuscula`. Não faça push, merge nem PR: o dono do projeto cuida disso.
- Siga o padrão do repositório: **escreva primeiro o plano** em `docs/superpowers/plans/2026-11-28-ajustes-de-usabilidade.md`, com todos os textos de tela e de aviso novos (seção 4.5), e só depois implemente, etapa por etapa.
- Cada etapa termina com `pnpm lint && pnpm typecheck && pnpm test` passando. Rode `pnpm db:test:prepare` depois de cada migration e `pnpm test:e2e` ao fim das etapas que mudam telas.
- **Ambiente local:** o Docker Desktop precisa estar aberto. Depois rode `pnpm db:up`, confira se há migrations pendentes com `pnpm exec prisma migrate status` (se houver, rode `pnpm db:deploy` e `pnpm exec prisma generate`) e só então `pnpm dev`.
- Regras que **não mudam**:
  - do paciente, guardamos só nome e celular, mais os responsáveis;
  - o telefone completo nunca vai para log nem para auditoria (`maskPhoneForLog`);
  - o código de entrada só é guardado como hash;
  - fuso `America/Sao_Paulo`;
  - letra grande, uma ação por tela e confirmação em página própria (sem pop-up);
  - tudo que o usuário lê fica em português do Brasil e em linguagem simples.
- **Fora do escopo:** a tela de auditoria (seção 7). Não mexa nela, a não ser no formato dos `details` que a etapa 4 obriga a mudar.

## 1. Resumo das decisões

| # | Problema relatado | Decisão |
|---|---|---|
| 1 | Em `/admin/pacientes`, o formulário de cadastro fica sempre aberto, com 3 responsáveis, e empurra a lista para baixo | O cadastro vai para uma página própria, aberta por um botão "Novo paciente". O formulário começa com 1 responsável e tem um botão "Novo responsável" que acrescenta outro, até `MAX_RESPONSAVEIS` |
| 2 | A busca de pacientes só filtra com Enter ou "Procurar", recarrega a página e volta para o topo | A busca filtra enquanto a pessoa digita, sem recarregar a página nem perder a rolagem, e ignora acentos e maiúsculas |
| 3 | Cada celular recebe um código diferente, e com muitos responsáveis são muitos números | São **dois códigos**: um para o paciente e um **único, compartilhado**, para todos os responsáveis. "Gerar novo código" vira dois botões |
| 4 | Em "Nova consulta", o paciente é escolhido num `<select>` com todos os nomes, e a busca por tecla do navegador se perde | Um campo de busca com sugestões (combobox acessível), que acha o paciente por qualquer parte do nome e ignora acentos e maiúsculas |
| 5 | O painel está lento: mais de 3 s para trocar de página | Medir primeiro no build de produção. Depois, acrescentar `loading.tsx` e corrigir só os gargalos que a medição mostrar |
| — | A tela de auditoria está feia e desorganizada | **Adiado.** O dono do projeto quer uma conversa própria sobre ela (seção 7) |

## 2. Cadastro de paciente em página própria (item 1)

**Hoje:** `src/app/(equipe)/admin/pacientes/page.tsx`, nas linhas 39 a 68, mostra sempre o formulário, com `LINHAS_DE_RESPONSAVEL` fixo em `MAX_RESPONSAVEIS` (3, definido em `src/features/pacientes/responsaveis.ts:10`).

**Depois:**

- Nova rota `src/app/(equipe)/admin/pacientes/novo/page.tsx`, que repete o padrão de `/admin/agenda/nova`. Ela exige `requireStaff(["ADMIN"])`, tem o título "Novo paciente", um link "Voltar para pacientes" e o mesmo texto explicativo de hoje.
- Em `/admin/pacientes`, a seção de cadastro sai e, no lugar dela, entra um link com cara de botão "Novo paciente", ao lado do título. A lista fica logo abaixo do título.
- **Responsáveis dinâmicos:** um componente cliente `ResponsaveisDoCadastro` (colocado junto da página ou em `src/features/pacientes/`):
  - começa com **1 linha** (nome + celular), que é opcional, como hoje;
  - o botão "Novo responsável" acrescenta uma linha a cada clique e some quando chega a `MAX_RESPONSAVEIS`;
  - cada linha, a partir da segunda, tem um botão "Tirar este responsável" (ou similar), para corrigir um clique por engano;
  - os campos mantêm os nomes `responsavelNome{n}` / `responsavelTelefone{n}`, numerados de 1 a N sem buracos, para a Server Action (`criarPacienteAction` em `src/features/pacientes/actions.ts`) continuar lendo do mesmo jeito. Confira se o parser aceita linhas faltando; se não aceitar, renumere ao remover;
  - o foco vai para o campo de nome da linha nova quando ela é criada.
- Depois de cadastrar, a mensagem com os códigos (etapa 4) aparece na própria página `novo`, como hoje, porque `FormularioDeAcao` mostra o `aviso`. O formulário deve voltar vazio ou levar a pessoa para a ficha do paciente. **Decida no plano** qual das duas opções é mais simples sem perder a mensagem com os códigos, que só aparece uma vez.

**Testes:** e2e cadastrando um paciente com 0, 1 e 2 responsáveis pela página nova. O botão "Novo responsável" some depois da terceira linha. O axe passa na página nova.

## 3. Busca de pacientes enquanto digita (item 2)

**Hoje:** em `/admin/pacientes`, nas linhas 74 a 93, a busca é um `<form method="get">` com o botão "Procurar". `listarPacientes` (`src/features/pacientes/cadastro.ts:~160`) filtra com `name: { contains, mode: "insensitive" }`, que **não ignora acentos**, e pagina de `PACIENTES_POR_PAGINA` (20) em 20.

**Depois:**

- Um componente cliente `BuscaDePacientes` substitui o formulário:
  - um campo de texto e a caixa "Só quem não ativou os lembretes";
  - ao digitar, espera **300 ms** sem novas teclas e chama `router.replace("/admin/pacientes?…", { scroll: false })`. Ao marcar ou desmarcar a caixa, atualiza na hora;
  - **a URL continua sendo a fonte da verdade.** Os parâmetros `busca` e `semLembretes` ficam como estão, e qualquer mudança no filtro volta para `pagina=1`;
  - durante a busca, mostra um "Procurando…" discreto (por exemplo, com `useTransition`), com `aria-live="polite"`, sem tirar o foco do campo;
  - o botão "Procurar" sai. Se o JavaScript falhar, Enter no campo ainda envia o formulário GET (mantenha o `<form method="get">` por baixo, como alternativa).
- **Busca sem acento:** "joao" precisa achar "João", e "conceicao", "Conceição".
  - **Recomendado:** uma migration nova com `CREATE EXTENSION IF NOT EXISTS unaccent;`. Na busca, `listarPacientes` passa a comparar `unaccent(name) ILIKE unaccent('%' || $busca || '%')` com SQL tipado ou `$queryRaw` parametrizado (nunca concatene a string da busca). Pagine pelos ids e depois busque os campos com o Prisma, ou faça tudo no SQL. Confirme que a imagem do Postgres no `docker-compose.yml` e a do deploy têm a extensão `unaccent`; a imagem oficial do Postgres tem.
  - Não crie uma coluna nova com o nome normalizado. Seria mais um dado pessoal para manter e anonimizar (LGPD).
  - Escape `%` e `_` digitados pela pessoa.
- A mesma regra de comparação (ignorar acentos e maiúsculas e achar qualquer parte do nome) vale para o item 4. No lado do cliente, crie uma função pura `normalizarParaBusca(texto)`, que faz NFD, tira os acentos, passa para minúsculas e apara os espaços, com teste table-driven.

**Testes:** integração de `listarPacientes` com acentos, maiúsculas, `%` digitado e paginação. e2e: digitar sem apertar Enter, a lista filtrar e a página não voltar para o topo.

## 4. Dois códigos de entrada: paciente e responsáveis (item 3)

### 4.1 Regra

- **Paciente:** um código só dele, para o celular do paciente. Nada muda.
- **Responsáveis:** **um único código**, igual para todos os celulares de responsável daquele paciente (ou mais, se alguém tiver outro cadastro). Cada celular usa o código uma vez, para entrar.
- **Por que dois e não um:** com um código só para todos, um responsável poderia digitar o celular do paciente com esse código e entrar como se fosse o paciente. Separar os dois impede isso.
- **Risco aceito:** um responsável pode entrar pelo celular de outro responsável do mesmo paciente. Os dois têm as mesmas permissões, então o dono do projeto aceitou esse risco. **Exceção (decisão do dono do projeto em 2026-11-29):** quem tem outro cadastro na clínica recebe um "código próprio". Se o responsável B também alcança outros pacientes, o responsável A poderia digitar o celular de B com o código compartilhado e abrir esses outros pacientes; o risco aceito só vale quando o celular de B alcança apenas este paciente.
- **Gerar um código novo não desconecta ninguém.** O código só serve para entrar. Sessões terminam apenas quando um responsável é removido ou encerrado (`retirarAcessoDoNumero` e `encerrarSessoesDoResponsavel` em `responsaveis.ts`), quando o celular de um responsável ou do paciente muda (o número antigo perde o acesso), quando um número ganha um vínculo e passa a alcançar mais de um paciente (`encerrarSessoesDeQuemAlcancaOutros`: cadastrar paciente, adicionar responsável, trocar o celular de um responsável ou do paciente; decisão do dono do projeto em 2026-11-29, porque uma sessão aberta pelo celular de outro responsável com o código compartilhado passaria aos outros pacientes desse número), em ações de privacidade da LGPD (`lgpd.ts`) ou quando expiram (180 dias). `issueClinicCode` e `invalidateClinicCodes` não mexem em `Session`, e isso **deve continuar assim**. Cubra com teste.
- **Responsável adicionado depois do cadastro** (ou celular de responsável trocado): gera um **novo código dos responsáveis para todos**. O código não pode ser reaproveitado, porque o banco só guarda o hash. Quem já entrou continua conectado, menos o número que passou a alcançar outro paciente (regra acima); quem ainda não entrou precisa do código novo, e o aviso diz isso.
- **Remover ou encerrar um responsável** não gera código novo.
- **Paciente sem celular próprio** (só com responsáveis): recebe só o código dos responsáveis. **Paciente sem responsáveis**: só o código dele.

### 4.2 Banco e `otp.ts`

- **Sem mudança de schema.** O `OtpChallenge` continua sendo um por telefone, com `codeHash = HMAC(pepper, "phone:code")`. Gravar o mesmo código para vários telefones gera hashes diferentes e desafios independentes, e cada telefone consome o seu.
- `issueClinicCode(tx, { phone, agora, gerarCodigo })` já aceita `gerarCodigo` injetável (`src/features/auth/otp.ts:81`). Para os responsáveis, gere o código **uma vez** e passe `gerarCodigo: () => codigo` em cada chamada, o que pode dispensar mudanças em `otp.ts`. Se ficar mais claro, crie em `otp.ts` uma função `issueSharedClinicCode(tx, { phones, agora })` que devolve um `CodigoEmitido`.
- O código do responsável e o do paciente **vêm de sorteios separados**. Nunca reaproveite um para o outro.
- **Celular que é responsável de mais de um paciente** (ou que é paciente em uma ficha e responsável em outra): o desafio é por telefone, então o código emitido por último substitui o anterior ainda não usado daquele número. **Hoje já funciona assim.** Mantenha esse comportamento e documente no README. Na entrada, `pacientesDoTelefone` já lista todos os pacientes daquele número.

### 4.3 Domínio (`src/features/pacientes/`)

- Nova função, por exemplo `emitirCodigoDosResponsaveis(tx, patientId, agora)`. Ela lê os celulares dos responsáveis ativos, sorteia um código, emite um desafio por celular e devolve `CodigoEmitido | null` (`null` quando não há responsáveis).
- `criarPaciente` (`cadastro.ts:34`) passa a devolver `{ id, codigos: { paciente: CodigoEmitido | null; responsaveis: CodigoEmitido | null } }` no lugar da lista `CodigoDoNumero[]`. Remova `CodigoDoNumero` se ninguém mais usar.
- `adicionarResponsavel` (`responsaveis.ts:84`) e `atualizarResponsavel` (quando o celular muda) usam `emitirCodigoDosResponsaveis` no lugar de `issueClinicCode` para um número só.
- `gerarCodigoDeAcesso` (`cadastro.ts:85`): o parâmetro `para` passa de `"paciente" | { guardianId }` para `"paciente" | "responsaveis"` (troque o tipo `ParaQuem`). `"responsaveis"` sem nenhum responsável devolve `err("nao_encontrado")`. Remova o caminho por `guardianId`.
- **Auditoria:** mantenha as ações (`paciente.criar`, `paciente.gerar_codigo`, `paciente.responsavel.adicionar`). Em `details`, registre só o que importa e sem telefone completo, por exemplo `{ para: "paciente" | "responsaveis", validoAte, responsaveis: n }`. Nomes e datas legíveis ficam para a conversa da seção 7.

### 4.4 Telas

- **Ficha do paciente** (`src/app/(equipe)/admin/pacientes/[id]/page.tsx`, `CodigosDeEntrada`, linhas 66 a 108): no lugar de um bloco por número, mostre **dois blocos**:
  - **Paciente:** aparece só se o paciente tem celular. Mostra o celular, "Há um código ativo, válido até X" ou "Nenhum código ativo", e o botão **"Gerar novo código do paciente"**.
  - **Responsáveis:** aparece só se há responsáveis. Lista os responsáveis e, para cada um, se o código ainda está ativo naquele celular (com `clinicCodeStatus` por telefone; o responsável que já entrou aparece sem código ativo, e isso é normal). Tem um único botão **"Gerar novo código dos responsáveis"**.
- O texto explicativo da seção muda para explicar os dois códigos (rascunho na seção 4.5).
- O formulário de cadastro (seção 2), o de adicionar responsável e o de trocar o celular de um responsável mostram o aviso novo (seção 4.5).

### 4.5 Textos (rascunho: o plano deve trazer a versão final para o dono do projeto revisar)

Hoje os avisos ficam em `actions.ts` (`avisoDoCodigo`, `avisoDosCodigos`, `ROTEIRO_DA_RECEPCAO`). Mantenha `legivel()`, que mostra o código como "123 456", e o roteiro da recepção.

- **Cadastro com paciente e responsáveis:** "Código do paciente: 123 456. Código dos responsáveis (o mesmo para todos): 789 012. Valem até {dia e hora}. Anote agora: eles não aparecem de novo. {roteiro}"
- **Cadastro só com paciente:** igual ao de hoje (`avisoDoCodigo`).
- **Cadastro só com responsáveis:** "Código dos responsáveis (o mesmo para todos): 789 012. Vale até …"
- **Novo código dos responsáveis** (ao gerar de novo, adicionar um responsável ou trocar o celular de um): "Novo código dos responsáveis: 789 012. Vale até …. O código anterior deixou de valer para quem ainda não entrou. Quem já entrou continua conectado. Anote agora: ele não aparece de novo. {roteiro}"
- **Texto da seção "Códigos de entrada" na ficha:** "O paciente tem um código só dele. Os responsáveis usam um código só, o mesmo para todos. Cada pessoa digita o próprio celular no aplicativo e depois o código. O código vale por 24 horas e só pode ser usado uma vez em cada celular. Não dá para ver de novo um código já gerado: se alguém perdeu, gere outro. Gerar outro não desconecta quem já entrou."

### 4.6 Testes (integração, com o banco de teste)

- Cadastro com 2 responsáveis gera 2 códigos. Os dois celulares de responsável entram com o **mesmo** código, cada um uma vez, e o celular do paciente entra só com o código dele.
- O código dos responsáveis **não** funciona no celular do paciente, e o do paciente não funciona no celular de um responsável.
- "Gerar novo código dos responsáveis" invalida o código anterior nos celulares que ainda não entraram e **não apaga nem altera nenhuma `Session`**.
- Adicionar um responsável gera um código novo para todos os responsáveis. Remover um responsável não gera.
- `gerarCodigoDeAcesso(…, "responsaveis")` sem responsáveis devolve `nao_encontrado`.
- Atualize `cadastro.int.test.ts` e `otp.int.test.ts`. O e2e do cadastro confere os dois códigos no aviso.

## 5. Escolher o paciente em "Nova consulta" (item 4)

**Hoje:** `src/app/(equipe)/admin/agenda/nova/page.tsx:33` usa `<Selecao name="patientId">` com todos os pacientes de `pacientesParaAgendar()` (`cadastro.ts:204`): ativos, não anonimizados, em ordem de nome, `take: 1000`.

**Depois:**

- Um componente cliente `EscolherPaciente`, seguindo o padrão **ARIA combobox** (WAI-ARIA APG, "combobox with listbox popup"):
  - um `<input role="combobox">` com o rótulo "Paciente", `aria-expanded`, `aria-controls` e `aria-activedescendant`, e uma `<ul role="listbox">` com `role="option"`;
  - filtra enquanto a pessoa digita, com `normalizarParaBusca` (seção 3), e acha o nome **por qualquer parte**: "silva" acha "Maria da Silva";
  - teclado: ↓/↑ navegam, Enter escolhe, Esc fecha, Tab sai. Com o mouse, clicar escolhe;
  - mostra no máximo cerca de 50 sugestões, com a mensagem "Continue digitando para ver menos nomes" quando houver mais, e "Nenhum paciente com esse nome" quando não houver nenhum;
  - envia um `<input type="hidden" name="patientId">`. Se a pessoa mudar o texto depois de escolher, o `patientId` é limpo, para nunca enviar um paciente diferente do nome que aparece no campo;
  - a validação no servidor (`agendarAction`) continua igual; o paciente obrigatório já é validado lá.
- **Dados:** com até 1000 pacientes, filtrar no cliente está bem. A página manda só `{ id, name }`. Se a clínica passar de 1000, troque por uma busca no servidor (Server Action ou Route Handler com debounce e `LIMIT`); deixe essa troca anotada no README, mas não a implemente agora.
- **Sem dependência nova**, a não ser que o projeto já tenha uma biblioteca de combobox (hoje não tem).
- Procure outros `<select>` de paciente no painel (`Selecao` + pacientes) e use o mesmo componente neles. Hoje só existe o de `agenda/nova`.

**Testes:** unitário table-driven de `normalizarParaBusca` e do filtro (acentos, maiúsculas, parte do nome, espaços). e2e: agendar escolhendo o paciente digitando "joao" e apertando Enter. O axe passa na página.

## 6. Lentidão ao trocar de página (item 5)

**Contexto:** a lentidão foi sentida no `next dev`, que monta cada rota na primeira visita, e numa máquina com pouca memória (o servidor de desenvolvimento chegou a ser encerrado por falta de memória). Tempo medido no modo de desenvolvimento não vale como referência.

**Encontrado até agora:** não há nenhum `loading.tsx` em `src/app`, então ao clicar nada muda na tela até a página nova chegar inteira. A navegação já usa `next/link` (`NavEquipe`, `NavPaciente`). O `next.config.ts` não tem nenhuma opção de cache.

**Etapa (nesta ordem):**

1. **Medir antes de mexer.** Rode `pnpm build && pnpm start` e meça o tempo de navegação entre as páginas principais do painel (agenda, pacientes, ficha do paciente, nova consulta, configurações) e da área do paciente. Faça 3 medições de cada, pelo DevTools ou por um script Playwright. Registre os números no plano.
2. **`loading.tsx`** nos grupos `(equipe)` e `(paciente)`, com um esqueleto simples que respeite a letra grande e o contraste. Antes, leia o guia de `loading.tsx` e Suspense em `node_modules/next/dist/docs/`.
3. **Consultas por página:** procure `await`s em sequência que não dependem um do outro (troque por `Promise.all`), consultas repetidas na mesma requisição (use `cache()` do React, por exemplo para `requireStaff` e a sessão), listas sem `LIMIT` e índices faltando para os filtros usados.
4. Leia no guia do Next 16 os padrões de prefetch e cache (`cacheComponents`, `use cache`) e **só ative algo se a medição mostrar ganho**. Dados por usuário e por sessão nunca vão para cache compartilhado.
5. Meça de novo e registre o antes e o depois no plano e na mensagem do commit. **Meta:** trocar de página em menos de 1 s no build de produção local.

## 7. Fora do escopo: tela de auditoria

O dono do projeto acha a tela `/admin/auditoria` feia e desorganizada e **quer uma conversa própria sobre ela**. Não planeje nem implemente nada nela agora. Registro para essa conversa:

- **Exemplo do problema:** o cadastro de um paciente aparece como `telefone: (62) 9****-2345 · responsaveis: 1 · codigoValidoAte: 2026-11-30T00:20:28.096Z`. Aparecem os nomes internos dos campos, e a data está em ISO, no fuso UTC.
- **Código:** `src/app/(equipe)/admin/auditoria/page.tsx` e `src/features/auditoria/consulta.ts`.
- A etapa 4 muda o formato dos `details` das ações de código. Leve isso em conta nessa conversa.

## 8. Etapas e commits

| Etapa | Conteúdo | Commit sugerido |
|---|---|---|
| 1 | `normalizarParaBusca` + migration `unaccent` + `listarPacientes` sem acentos + testes | `feat: search patients ignoring accents` |
| 2 | Busca enquanto digita em `/admin/pacientes` (seção 3) | `feat: filter patients as you type` |
| 3 | Página `/admin/pacientes/novo` + responsáveis dinâmicos (seção 2) | `feat: move patient sign-up to its own page` |
| 4 | Dois códigos: paciente e responsáveis (seção 4) | `feat: share one login code among guardians` |
| 5 | Combobox para escolher o paciente em "Nova consulta" (seção 5) | `feat: search patient by name when scheduling` |
| 6 | Medição + `loading.tsx` + correção dos gargalos (seção 6) | `perf: add loading states and fix slow pages` |
| 7 | Documentação: README, `docs/requisitos.md` e specs de 2026-11-16 e 2026-11-27 (regra dos dois códigos, busca sem acento, limite de 1000 no combobox) | `docs: update docs for usability changes` |

A etapa 1 vem antes da 2 e da 5 porque as duas usam a mesma regra de busca. A etapa 4 mexe na entrada do paciente: rode também o e2e de entrada inteiro.

## 9. Critérios de aceite

- [x] Em `/admin/pacientes`, a lista aparece logo abaixo do título, e "Novo paciente" abre a página de cadastro.
- [x] O cadastro começa com 1 responsável, "Novo responsável" acrescenta até 3, e dá para tirar uma linha acrescentada por engano.
- [x] Digitar na busca filtra sozinho em menos de cerca de 1 s, sem recarregar a página nem voltar para o topo, e "joao" acha "João".
- [x] O cadastro com responsáveis mostra 2 códigos (ou mais, se alguém tiver outro cadastro): o do paciente e o dos responsáveis.
- [x] A ficha do paciente tem "Gerar novo código do paciente" e "Gerar novo código dos responsáveis".
- [x] Gerar um código novo não desconecta ninguém, e adicionar um responsável só desconecta o número dele quando esse número passa a alcançar outro paciente (há teste cobrindo isso).
- [x] Em "Nova consulta", digitar parte do nome, sem acento, acha o paciente, e dá para escolher só pelo teclado.
- [x] Os tempos de navegação no build de produção estão medidos antes e depois, e as páginas mostram um estado de carregamento.
- [x] `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` passam.
