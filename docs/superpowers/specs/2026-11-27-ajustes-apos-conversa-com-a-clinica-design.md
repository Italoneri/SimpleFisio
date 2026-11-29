# SimpleFisio — ajustes depois da conversa com a clínica

Data: 2026-11-27 (revisado no mesmo dia depois de duas revisões críticas). Aprovado pelo dono do projeto (aluno que conversou com a recepção da clínica-escola da UCB).

**Vocabulário deste documento:** "dono do projeto" é o aluno acima; "construtor" é quem implementa; **"responsável" é só o familiar ou cuidador do paciente** (seção 6). Não use "responsável" em outro sentido no plano nem no código.

Este documento reúne tudo o que foi decidido nessa conversa. **Onde ele contradiz** o README, `docs/requisitos.md`, `2026-11-13-simplefisio-design.md` ou `2026-11-16-codigo-de-acesso-do-paciente-design.md`, vale este documento, e os outros devem ser atualizados (seção 10).

Duas decisões ainda são do dono do projeto e estão na **seção 15**. Enquanto ele não decidir, use o **padrão provisório** descrito lá, sem parar o trabalho.

## 0. Leia antes de começar

- **`AGENTS.md`**: este Next.js (16.x) tem mudanças incompatíveis. Leia o guia relevante em `node_modules/next/dist/docs/` antes de escrever código (por exemplo, `src/proxy.ts` no lugar de `middleware`, `PageProps`, cookies só gravados em Server Action, Route Handler ou proxy).
- Leia também `README.md`, `docs/requisitos.md` e os dois specs citados acima. Eles explicam decisões que continuam valendo.
- Trabalhe em uma branch nova a partir de `chore/oracle-deploy` (sugestão: `feat/ajustes-clinica`). **Um commit por etapa** (seção 11), com mensagens em inglês no padrão do repositório (`feat:`, `fix:`, `chore:`, `docs:`, `test:`).
- Siga o padrão do repositório: este documento é o spec. **Escreva primeiro o plano** em `docs/superpowers/plans/2026-11-27-ajustes-clinica.md` e só depois implemente, etapa por etapa. O plano deve **listar todos os textos de aviso** nas duas versões (ver seção 6, "Texto") para o dono do projeto revisar antes de implementar.
- Cada etapa termina com `pnpm lint && pnpm typecheck && pnpm test` passando. Rode `pnpm db:test:prepare` depois de cada migration e **`pnpm test:e2e` ao fim das etapas 1 a 6**, porque todas mudam telas.
- **Cada etapa atualiza a documentação do que mexeu** (README, `.env.example`, trechos de `docs/requisitos.md`). A etapa 7 faz a varredura final (seção 10).
- **Migrations novas; nunca edite as antigas.** Todos os dados atuais são fictícios: a migration pode apagar colunas e dados sem se preocupar em preservar nada. Atualize o seed de demonstração.
- Regras que **não mudam**: do paciente só nome e celular (mais o que a seção 6 acrescenta); telefone completo nunca em log nem em auditoria (`maskPhoneForLog`); código de entrada só como hash; textos de aviso sem link e com o aviso contra golpes; fuso `America/Sao_Paulo`; letra grande, botões de 56 px ou mais, uma ação por tela, confirmação em página própria (sem pop-up); telas do paciente passando no axe.
- Tudo o que o usuário lê fica em português do Brasil, em linguagem simples. O paciente é idoso.
- **Não altere** as antecedências dos lembretes (24 h e 2 h) nem os textos dos lembretes comuns além do que está aqui. O dono do projeto vai detalhar os lembretes em outra conversa (seção 9).

## 1. Contexto e mudança de foco

A clínica-escola de Fisioterapia da UCB atende com **estagiários**, e a rotatividade é grande. A recepção faz tudo: cadastra pacientes, marca e cancela consultas e entrega os códigos de entrada. A clínica **não terá nada que gere custo**: nem SMS, nem WhatsApp (API).

O objetivo do aplicativo é **levar o idoso até a recepção** na hora certa. Ele não diz com quem nem em qual sala o paciente será atendido. Por isso saem profissionais, salas e limite de pacientes por horário, e entram mudanças que ajudam a recepção a avisar e a ligar para quem não recebeu o aviso.

## 2. Resumo das decisões

| # | Decisão | Etapa |
| --- | --- | --- |
| 1 | Sem SMS e sem WhatsApp. A única entrada do paciente é o código gerado pela recepção. | 1 |
| 2 | A sessão do paciente dura 180 dias **sem abrir o app** e renova a cada uso. | 2 |
| 3 | Sem profissionais e sem salas. A recepção marca presença e falta. O paciente é levado à recepção. | 3 |
| 4 | Sem limite de pacientes por horário. A recepção sabe a lotação. | 3 |
| 5 | Paciente pode ter **responsáveis** (mais de um) que veem as consultas e recebem os avisos dele. | 4 |
| 6 | A recepção vê quem ativou os lembretes no celular e quem não ativou. | 5 |
| 7 | **Suspender atendimento** por intervalo (das X às Y): cancela as consultas, avisa os pacientes e mostra quem a recepção precisa ligar. | 6 |
| 8 | Lembretes em detalhe: **pendente**. | seção 9 |

## 3. Etapa 1 — Entrada só com o código da clínica (sem SMS e sem WhatsApp)

### O que sai

- A pasta `src/features/auth/sms/` inteira (`SmsProvider`, `console`, `http`, `arquivo` e o teste) e `requestOtp`, `enviarSms`, `otpSmsText`.
- As ações `pedirCodigo` e `reenviarCodigo`, e os botões "Receber código por SMS" e "Enviar novo código".
- As variáveis `SMS_PROVIDER` e `SMS_FILE_PATH` (em `src/lib/env.ts`, `.env.example`, `.env.test`, `deploy/oracle/.env.example`, README e `deploy/oracle/README.md`).
- Os canais de lembrete `sms.ts` e `whatsapp.ts`. Em `NomeDoCanal` e em `NOTIFICATION_CHANNEL` ficam só **`console`** (desenvolvimento; continua recusando produção) e **`webpush`**.
- A origem `SMS` do `OtpChallenge` e o enum `OtpOrigin`: só existe código da clínica. O código continua guardado só como hash, vale 24 h, é de uso único e tem 5 tentativas. Ao remover a coluna `origin`, o índice `[phone, origin, createdAt]` sai junto: crie `@@index([phone, createdAt])` no lugar.
- Os limites de "pedir código" (`otpPorTelefone` e `otpPorIp`).
- Todo texto que cita SMS: tela Entrar, tela do código, `src/app/(paciente)/e-a-clinica/page.tsx`, a ajuda de `diasDeSessao` em Configurações, README, docs. Em `/e-a-clinica`, o item "Pede senha ou o código de 6 números que chega por mensagem." passa a ser **"Pede senha ou o código de 6 números que a recepção entrega a você."**

### Nova entrada do paciente

1. **`/entrar`**: "Digite o número do seu celular. Para entrar, você precisa de um código que a recepção da clínica entrega para você." Um botão só: **"Continuar"**. Abaixo, "Ligar para a clínica" (para quem ainda não tem código). Mantêm-se "Como saber se é mesmo a clínica?", "Quais dados a clínica guarda?" e "Sou da equipe da clínica".
2. **`/entrar/codigo`**: "Digite o código que a clínica passou para este número", com o telefone em destaque, campo de 6 números (`autocomplete="one-time-code"`), "Trocar o número" e, para quem não tem código, "Ligue para a clínica e peça um novo código".
3. A conferência (`verifyOtp`) continua como hoje: 6 números, uso único, 24 h, 5 tentativas por código, **uma única mensagem de erro** para código errado, vencido ou bloqueado. A tela **nunca revela** se um celular é de paciente: digitar um número desconhecido leva à tela do código do mesmo jeito.
4. **Roteiro para a recepção.** Logo depois de gerar um código, a tela do admin mostra: "1) Peça para o paciente instalar o aplicativo na tela inicial. 2) Peça para abrir o aplicativo pelo ícone. 3) Só então digitar o celular e o código." Motivo: no iPhone, o aplicativo instalado não divide o login com o Safari, e o código é de uso único. Quem entra pelo Safari e depois instala precisaria de um código novo. Repita isso no README.

### Limite de tentativas por IP

Como o "pedir código" deixou de existir, acrescente um limite por IP nas **tentativas de conferência**, com estas regras:

- Conta **só tentativa errada** (código errado, vencido ou bloqueado). Antes de conferir, verifique o limite **sem registrar**; registre só quando errar. Acrescente em `limites.ts` uma função que apenas conta, ao lado de `consumeRateLimit`.
- **20 tentativas erradas em 15 minutos** por IP (`LIMITES.codigoPorIp`, no mesmo molde de `loginPorIp`).
- **Motivo:** o código é entregue em mãos, e o idoso entra ali mesmo, no Wi-Fi da clínica, com o mesmo IP de todos os outros (a operadora em CGNAT faz o mesmo). Entradas certas não podem gastar o limite.
- A mensagem tem que bater com a janela: "Muitas tentativas. Espere 15 minutos e tente de novo, ou ligue para a clínica."
- "Conferir sem registrar e registrar só ao errar" não é atômico: erros simultâneos podem passar um pouco de 20. **Aceito**, porque o limite de 5 tentativas por código continua valendo e é ele que protege o código. Registre isso num comentário em `limites.ts`.

### Lembretes: canal

Em produção o canal é `webpush`. Retire do README as instruções de SMS e WhatsApp e atualize `NOME_DO_CANAL` em `src/app/(equipe)/admin/lembretes/page.tsx`. **Não mude o comportamento do `ConsoleChannel`** (ver seção 15; a única exceção é a adaptação de tipo da etapa 4).

### WhatsApp como contato (a confirmar com o dono do projeto)

Ainda não se sabe se a clínica tem um WhatsApp comum para contato. **Torne o WhatsApp opcional**, em todos os lugares onde ele aparece:

- `/falar`: o botão "Falar no WhatsApp" e a linha "WhatsApp da clínica".
- `/e-a-clinica`: o trecho com o número "oficial" e o texto "se a mensagem vier de outro número".
- Configurações: `src/app/(equipe)/admin/configuracoes/page.tsx`, `src/features/configuracoes/actions.ts` (hoje `whatsappGreeting` exige `min(2)` e `whatsapp` exige um celular válido) e `atualizar.ts`. Os dois campos passam a poder ficar vazios.
- Migration: `officialWhatsapp` e `whatsappGreeting` anuláveis.

Sem número preenchido, nada de WhatsApp aparece em nenhuma tela. Não apague o recurso.

### Testes

Os testes e2e hoje leem o código no arquivo de SMS (`.e2e/sms.json`, via `SMS_PROVIDER=arquivo`). Troque por um helper que gera o código da clínica (pelo mesmo caminho do admin ou direto com `issueClinicCode`). Atualize `otp.int.test.ts` (remova os cenários de SMS), `cadastros.int.test.ts`, `lgpd.int.test.ts`, `src/test/db.ts` e, **já nesta etapa**, `e2e/apoio.ts` e `e2e/entrada.spec.ts` (o botão "Receber código" deixa de existir). Acrescente testes do novo limite: entradas certas não o gastam e a janela é de 15 minutos.

## 4. Etapa 2 — Sessão do paciente: 180 dias, renovável

Hoje a sessão dura 90 dias **fixos**, contados do login. O campo `lastSeenAt` existe e nada o atualiza, então quem usa o app todo dia cai no dia 90.

- **Padrão passa a 180 dias** (`patientSessionDays` no schema por migration, `PATIENT_SESSION_DIAS_PADRAO` em `sessao.ts` e o seed). O número significa **"dias sem abrir o aplicativo"**. O admin continua podendo mudar de 1 a 365.
- **Renovação:** em `resolveSession`, para sessão de paciente, quando `lastSeenAt` for mais antigo que 24 h, atualize `lastSeenAt = agora` e `expiresAt = agora + dias` com um único `updateMany` condicional. **Não grave a cada requisição.** A sessão da equipe continua de 8 h fixas. Como a renovação só acontece a cada 24 h, "N dias sem abrir" vale, na prática, entre N−1 e N dias. Registre isso no README.
- **Cookie:** páginas não podem gravar cookie ao renderizar. Grave o cookie do paciente **uma vez**, no login, com validade longa fixa (400 dias, o máximo que os navegadores respeitam). Quem decide se a sessão vale é o banco (`expiresAt`). Ajuste `NovaSessao` e `setSessionCookie` para separar a validade do cookie da validade da sessão (equipe segue como está).
- **Configurações:** rótulo "Dias sem abrir o aplicativo até pedir um novo código". Ajuda: "Se o paciente ficar esse tempo sem abrir o aplicativo, a recepção precisa gerar um novo código para ele." Sem menção a SMS.
- "Sair" e "Encerrar sessões" continuam funcionando como hoje nesta etapa ("Encerrar sessões" muda na etapa 4).
- **Testes** em `sessao.int.test.ts`: renova depois de 24 h, não grava dentro de 24 h, vence depois de N dias sem uso.
- **Observação (registrar no README, testar em iPhone real):** ver o roteiro da recepção na etapa 1.

## 5. Etapa 3 — Sem profissionais, salas e limite de pacientes

A recepção opera tudo. O paciente só precisa saber o dia e a hora, e que deve ir à recepção.

### Banco

- `Appointment`: remover `professionalId`, `roomId` e o índice `[professionalId, startsAt]`.
- Remover o model `Room`, a rota `/admin/salas` e `src/features/salas/`.
- `User`: remover `displayName` ("como o paciente lê o nome"). `Role`: remover `PROFISSIONAL`; deixe só `ADMIN`, mantendo enum e coluna para o caso de um perfil futuro.
- `ClinicSettings`: remover `maxPatientsPerSlot`. **Acrescentar `receptionDirections`** (texto opcional, até 200 caracteres) com o rótulo "Como chegar à recepção" (ex.: bloco, andar).
- Restrição de exclusão: apagar `appointment_patient_professional_no_overlap` e criar `appointment_patient_no_overlap`, que impede o mesmo paciente em dois horários que se sobrepõem (`"patientId" WITH =`, `tstzrange("startsAt","endsAt",'[)') WITH &&`, `WHERE status <> 'CANCELADA'`).

### Ordem da migration

A nova restrição **falha** se já existir o mesmo paciente com dois profissionais no mesmo horário (hoje isso é permitido), o Postgres não remove valor de enum, e `Appointment.professionalId` tem `ON DELETE RESTRICT` (toda consulta aponta para um profissional, então apagar os usuários antes da coluna é recusado). Por isso, na mesma migration (gerada com `prisma migrate dev --create-only` e completada à mão) e nesta ordem:

1. Apagar os agendamentos que se sobrepõem para o mesmo paciente, olhando **só `status <> 'CANCELADA'`** (é o que a nova restrição cobre), mantendo o de `createdAt` mais antigo. Os `Reminder` deles saem em cascata.
2. Apagar a restrição `appointment_patient_professional_no_overlap`, o índice `[professionalId, startsAt]`, as colunas `professionalId` e `roomId` e o model `Room`.
3. Apagar tudo o que os usuários `PROFISSIONAL` criaram (`Appointment` e `AppointmentSeries` com `createdById` deles). **Regra única: apagar**, sem reatribuir (os dados são fictícios, e reatribuir depende de existir um admin). Depois, apagar os usuários `PROFISSIONAL` (as sessões saem em cascata e `AuditLog.actorUserId` vira nulo).
4. Recriar o tipo `Role` só com `ADMIN` (renomear o tipo antigo, criar o novo, converter a coluna, apagar o antigo).
5. Criar a nova restrição.

Não é preciso teste automático da migration com dados duplicados: o repositório não tem como aplicar as migrations só até a anterior. **Confira uma vez à mão** (banco local com o seed antigo e uma sobreposição criada de propósito, depois `pnpm db:migrate`) e registre no plano o resultado.

### Regras da agenda (`src/features/agenda/`)

- **Não há mais limite de pacientes por horário.** Remova `lotacaoMaxima`, `limitePorHorario` e o conflito `"lotado"`. Fica só o conflito `"paciente"` (o mesmo paciente já marcado naquele horário), garantido pela restrição do banco e traduzido por `comBloqueioDeConflito`. Ajuste os nomes em `NOMES_DAS_RESTRICOES`.
- **Trava global da agenda.** Troque `travarAgendaDoProfissional` por **`travarAgenda`**: um `pg_advisory_xact_lock` com chave fixa, usado em `criarConsulta`, `criarSerie`, `remarcarConsulta`, e também em suspender e reabrir (etapa 6). O volume da clínica é pequeno, então uma trava global é aceitável. Sem ela, uma consulta marcada ao mesmo tempo em que uma suspensão é confirmada nasceria dentro do intervalo suspenso, e dois cliques em "Confirmar" criariam duas suspensões.
- `Ator.role` passa a ser só `ADMIN`. Em `status.ts`, a recepção faz todas as transições: confirmar, realizada, faltou (as duas só depois do início) e cancelar. A correção REALIZADA ↔ FALTOU continua.
- `criarConsulta`, `criarSerie`, `remarcarConsulta`, `agendaEntre`, `consultaComDetalhes`, `participantesValidos` e `buscarConsultaDoAtor` perdem tudo o que é de profissional e de sala.

### Equipe

- `/admin/profissionais` vira **`/admin/equipe`**: criar, editar nome e e-mail, ativar e desativar, redefinir senha. **Sem escolha de perfil.** Continua valendo "não desativar a própria conta". Menu: "Equipe".
- Remover `/profissional/*` ("Minha agenda"), `profissionaisAtivos`, o filtro "Profissional" da agenda e tudo de `INCLUIR_PROFISSIONAL`.
- Seed: só o admin "Recepção" mais pacientes e consultas fictícios. Remova os profissionais e atualize o login no README.

### Telas da recepção

- **Nova consulta:** Paciente, Dia, Horário e "Repetir toda semana" (opcional). Sem Profissional e sem Sala. A duração padrão continua em Configurações.
- `AgendaDaEquipe` e `TabelaDeConsultas`: sem colunas de profissional e de sala.
- Configurações: remover "pacientes por horário"; acrescentar "Como chegar à recepção".

### Telas do paciente

- **Início:** o cartão "Sua próxima consulta" mostra a data por extenso e **"Venha à recepção da Fisioterapia."**, seguido de `receptionDirections` quando houver. Remover "com {profissional}".
- `/consultas` e `/historico` sem profissional. A exportação LGPD (`exportarPaciente`) sem profissional e sala.
- Os textos dos lembretes já não citam profissional; não mexa neles aqui.

### Testes

Atualize `conflito.int.test.ts`, `consultas.int.test.ts`, `regras.test.ts`, `cadastros.int.test.ts`, `lgpd.int.test.ts`, `sessao.int.test.ts`, `job.int.test.ts`, `remarcacao.int.test.ts`, `src/test/db.ts` e os e2e (`cenario.ts`, `apoio.ts`, `admin.spec.ts`, `paciente.spec.ts`, `entrada.spec.ts`, `lgpd.spec.ts`). Acrescente um teste de duas gravações simultâneas em `criarConsulta` para o mesmo paciente e horário. A migration é conferida à mão (ver "Ordem da migration").

## 6. Etapa 4 — Responsáveis (tutela)

Alguns pacientes são muito idosos e não têm mais acesso ao celular. Um familiar ou cuidador precisa ver as consultas dele e receber os avisos dele. A palavra para o usuário é **"Responsável"** (na recepção) e **"Você acompanha"** (no aplicativo). Não use "gestor".

### Dados

- Novo model **`PatientGuardian`**: `id`, `patientId` (→ `Patient`, `onDelete: Cascade`), `name`, `phone` (E.164), `createdAt`; `@@unique([patientId, phone])`, `@@index([phone])`. **Mais de um responsável por paciente**, no máximo 3 (checado pela aplicação). Um mesmo responsável pode estar em vários pacientes.
- Só nome e celular do responsável. Nada mais.
- `Patient.phone` continua opcional no banco. **Regras de negócio** (criar, editar e remover responsável):
  - paciente ativo precisa ter celular próprio **ou** pelo menos um responsável;
  - o celular de um responsável **precisa ser diferente** do celular próprio do paciente (se for igual, recuse com "Este número já é o do paciente.").

### Recepção (`/admin/pacientes`)

> Atualizado por `2026-11-28-ajustes-de-usabilidade-design.md`: dois códigos (paciente e responsáveis).

- Cadastro e edição ganham o bloco **"Responsáveis (opcional)"**: nome e celular (com `CampoTelefone`), adicionar e remover até 3. Aviso na tela: "Cadastre o responsável só com a autorização do paciente ou do responsável legal."
- O celular do paciente passa a ser opcional quando há responsável.
- **Códigos de entrada:** o código vale para o **celular**, como no spec de 2026-11-16. Ao cadastrar, a recepção vê dois códigos, uma única vez, com o roteiro da etapa 1: o do paciente e o dos responsáveis (o mesmo para todos os responsáveis que acompanham só este paciente; quem tem outro cadastro na clínica recebe um código só dele). Em "Gerar novo código do paciente" e "Gerar novo código dos responsáveis", a recepção escolhe qual dos dois gerar. `clinicCodeStatus` aparece por número.
- **Acrescentar um responsável na edição** gera um novo código dos responsáveis, o mesmo para todos os que acompanham só este paciente (quem tem outro cadastro na clínica recebe um código só dele), e mostra os códigos uma única vez, com o roteiro da etapa 1, como no cadastro.
- **Remover ou trocar o celular de um responsável** deve, na mesma transação: aplicar a regra **"Número que perde o acesso"** (abaixo) ao número antigo e apagar as inscrições de push ligadas a esse número para este paciente (ver "Notificações"). Sem isso, um responsável removido continuaria vendo as consultas, e com a renovação de 180 dias esse acesso nunca acabaria.
- **"Encerrar sessões deste responsável"** (botão em cada responsável, com confirmação em página própria): apaga todas as sessões com `verifiedPhone` igual ao número dele, em todos os pacientes que ele acompanha, e as inscrições de push ligadas a esse número. Serve para o responsável que perdeu o celular. Auditado, sem telefone.

### Número que perde o acesso a um paciente

A sessão aponta para **um** paciente de cada vez (`patientId`), mas o número (`verifiedPhone`) pode alcançar vários. Apagar uma sessão porque ela aponta para o paciente A derrubaria o responsável também nos outros pacientes que ele acompanha (seção 14). Por isso, **nunca apague sessões só por `patientId`**. Quando um número perde o acesso a A (responsável removido, celular do responsável trocado, celular próprio do paciente trocado, paciente anonimizado ou excluído), use uma função única (sugestão: `retirarAcessoDoNumero(tx, patientId, phone)`), na mesma transação:

1. **Sessões** com `patientId = A` e `verifiedPhone = número`: se o número ainda alcança outro paciente (`pacientesDoTelefone`, já sem A), a sessão é **reapontada** para o primeiro deles; se não alcança ninguém, é **apagada**.
2. **Códigos da clínica** do número: invalidados **só se o número não alcança mais ninguém**. Se ainda acompanha outros pacientes, o código pendente continua servindo para eles.

Casos:

- **Trocar o celular próprio do paciente:** aplique a regra ao número antigo. O cônjuge que divide o número antigo continua com a sessão, reapontada para ele mesmo. As sessões dos responsáveis de A não mudam.
- **Anonimizar e excluir:** aplique a regra a **cada** número que alcançava A (o celular próprio e os dos responsáveis) **antes** de anonimizar ou apagar (`Session.patient` é `onDelete: Cascade`, então depois seria tarde).
- **Paciente inativado:** não muda nada aqui; `resolveSession` já recusa paciente inativo.

### Entrada e identidade

- `pacientesDoTelefone(phone)` devolve os pacientes ativos e não anonimizados cujo celular **ou** o de algum responsável seja o número informado, com a marca `acompanha` (verdadeira quando o número é de responsável e não o próprio celular do paciente). **Aumente o `take` de 10 para 50**: um cuidador com muitos pacientes não pode perder nenhum. `verifyOtp`, `escolherPaciente`, `switchPatient` e a tela "Trocar de pessoa" passam a usar essa função.
- **`/entrar/quem`:** quando houver alguém que a pessoa acompanha, o título é **"De quem você quer ver as consultas?"** e o botão mostra "Maria — você acompanha". Sem acompanhados, continua "Quem é você?". Se só há uma pessoa, entra direto, como hoje. **Se dois nomes da lista têm o mesmo primeiro nome, esses botões mostram o nome completo** (com o cuidador de muitos pacientes isso fica comum).
- Entrando por um responsável, a pessoa vê e faz exatamente o que o paciente veria e faria (ver consultas, "Vou comparecer", "Não vou poder ir"). **No Início, quando `session.verifiedPhone` não é o celular próprio do paciente, o título é "Consultas de Maria"** e substitui o "Olá, Maria". Não mostre as duas frases.

### Notificações

Hoje `POST /api/push/inscricao` grava o aparelho só para o paciente da sessão. Com responsáveis, quem ativa os lembretes entrando como si mesmo não receberia os avisos de quem acompanha. **Exigência:** o aparelho que ativou recebe os avisos de **todas as pessoas que aquele celular gerencia**, inclusive vínculos criados depois, e deixa de recebê-los quando o vínculo é removido. Para isso:

- **`PushSubscription` continua por paciente** (`@@unique([patientId, endpoint])`), e ganha a coluna **`viaPhone`** (obrigatória, E.164): o `verifiedPhone` da sessão em que o aparelho foi inscrito. A migration **apaga as inscrições que já existem** antes de criar a coluna (os dados são fictícios; o aparelho se reinscreve sozinho na próxima abertura do Início).
- `salvarInscricao` grava (upsert) a inscrição para **cada paciente alcançado** pelo `verifiedPhone` da sessão (os do próprio celular e os que ele acompanha), com `viaPhone` preenchido.
- O aplicativo **reenvia, em silêncio e sem tocar em nada**, a inscrição que o navegador já tem sempre que o paciente abre o Início (a operação é idempotente). Assim, um vínculo criado depois passa a valer na próxima abertura, e um endereço de push renovado pelo navegador é atualizado.
- **Limitação aceita (registre no README):** o aparelho do responsável só passa a receber os avisos de um paciente novo **depois que ele abrir o aplicativo** pela primeira vez após o vínculo. Até lá, os avisos desse paciente podem cair em "Precisa ligar" (etapa 6). Por isso, ao cadastrar um responsável, o roteiro da recepção (etapa 1) vale também para ele.
- Remover um vínculo apaga as inscrições com `patientId` do paciente e `viaPhone` igual ao número do responsável.
- **Trocar o celular próprio do paciente** (`atualizarPaciente`): hoje apaga todas as sessões por `patientId`; passa a usar a regra "Número que perde o acesso" para o número antigo, e apaga as inscrições com `patientId` do paciente e `viaPhone` igual ao número antigo. Sem isso, o celular antigo continuaria recebendo os avisos.
- **`encerrarSessoes` do paciente** (celular próprio perdido): apaga **todas as sessões com `verifiedPhone` igual ao celular próprio** do paciente (o casal que divide o número cai junto, como já é, porque é o mesmo aparelho) e **só as inscrições com `patientId` do paciente e `viaPhone` igual ao celular próprio dele**. **Não** apaga por `patientId`: as sessões e inscrições dos responsáveis ficam (para derrubar um responsável existe "Encerrar sessões deste responsável"). Paciente **sem celular próprio**: o botão "Encerrar sessões" não aparece; a ficha indica usar o botão de cada responsável.

### Texto

Quando o paciente tem pelo menos um responsável, os avisos citam o paciente em **terceira pessoa** ("Lembrete da {clínica}: a consulta de {Nome} é amanhã…"), porque o aviso pode cair no celular do responsável. Sem responsável, o texto continua "Olá, {Nome}. …". São sete textos (`LEMBRETE`, `CRIADA`, `REMARCADA`, `CANCELADA`, `SERIE_CRIADA`, `SERIE_CANCELADA` e `ATENDIMENTO_SUSPENSO`) mais a saudação. **O plano deve listar todos, nas duas versões**, e o dono do projeto revisa antes de você implementar.

### Lembretes (job)

`job.ts`: `motivoParaIgnorar` hoje trata paciente **sem celular próprio** como "paciente removido". Passe a ignorar só quando o paciente está inativo, anonimizado ou sem nome. O canal `webpush` não usa o telefone, e `Recipient.phone` passa a ser opcional. **Exceção à regra de não mexer no `ConsoleChannel`:** ele chama `maskPhoneForLog(recipient.phone)`, que só aceita texto, então pode receber **só a adaptação de tipo** (sem celular, mostra "sem celular próprio"). O resultado que ele devolve não muda.

### LGPD

- Agora guardamos nome e celular de **uma terceira pessoa**. Reescreva o RNF01 e a página `/privacidade`: "do paciente: nome e celular; do responsável (opcional): nome e celular".
- Exportar inclui os responsáveis.
- **Anonimizar:** `anonimizarPaciente` é um `update`, então o cascade do banco **não roda**. Antes de apagar, aplique "Número que perde o acesso" a cada número que alcançava o paciente. Depois, `deleteMany` explícito de `PatientGuardian` do paciente e de **todas** as inscrições de push dele (por `patientId`, sem filtrar por `viaPhone`, ao contrário de `encerrarSessoes`). Não reaproveite a versão de `encerrarSessoes` de `removerAcessos`.
- **Excluir:** responsáveis e inscrições saem em cascata, mas as sessões também. Por isso, aplique "Número que perde o acesso" **antes** do `delete`.
- Auditoria: `paciente.responsavel.adicionar`, `paciente.responsavel.remover` e `paciente.responsavel.encerrar_sessoes`, sem telefone.
- **Testes:** `cadastro.int.test.ts`, `otp.int.test.ts`, `sessao.int.test.ts` (inclusive: responsável removido perde a sessão), testes de "Número que perde o acesso" (responsável de A e B, vendo A, é removido de A: a sessão passa para B e o código pendente dele continua; removido do único paciente: sessão apagada e código invalidado), `lgpd.int.test.ts` (`encerrarSessoes` apaga só as sessões e inscrições do celular próprio e mantém as do responsável; anonimizar e excluir não derrubam o responsável nos outros pacientes; anonimizar apaga todas as inscrições), testes da troca do celular próprio (o número antigo perde sessões, códigos e inscrições, e o cônjuge do número antigo continua com acesso), `webpush.int.test.ts`, **`src/app/api/push/inscricao/route.int.test.ts`**, **`textos.test.ts`** e e2e de entrada por responsável.

## 7. Etapa 5 — Lembretes no celular: quem ativou

Hoje o banco sabe quem ativou (`PushSubscription`), mas nenhuma tela mostra. O README diz que o paciente sem aparelho "aparece em destaque" em Admin → Lembretes, mas isso só acontece **depois** de um lembrete ter sido tentado e não ter para onde ir. Corrija o texto do README.

- Na **lista de pacientes** e na **ficha do paciente**: "Lembretes no celular: **Ativado em 12/11**" (data da inscrição mais recente) ou "**Não ativado**".
- Filtro na lista: **"Só quem não ativou"**.
- Como a inscrição é por paciente (etapa 4), "ativado" é simplesmente "o paciente tem alguma inscrição", inclusive as que chegaram pelo celular de um responsável.
- Ajuda curta na tela: "Ativado quer dizer que o paciente ou um responsável ligou os lembretes. Se desligar as notificações ou desinstalar o app, o registro continua até um envio falhar. No iPhone só funciona com o app na tela inicial."
- Teste de integração para a consulta que decide "ativado" e e2e do filtro.

## 8. Etapa 6 — Suspender atendimento

A recepção precisa fechar o atendimento por um **intervalo** (um evento de manhã, por exemplo), e não só o dia inteiro. Todas as consultas desse intervalo que ainda não começaram são canceladas, os pacientes são avisados e a recepção vê **quem não recebeu** para ligar. A palavra "interditar" **não** deve aparecer. Use **"Suspender atendimento"** (botão) e **"Atendimento suspenso"** (lista e menu).

### Dados

- Novo model **`ServiceSuspension`**: `id`, `startsAt`, `endsAt` (timestamptz), `createdById`, `createdAt`, `reopenedAt?`, `reopenedById?`. Está **ativa** enquanto `reopenedAt` for nulo.
- **`Appointment.suspensionId?`** (→ `ServiceSuspension`, `onDelete: SetNull`): preenchido nas consultas canceladas por uma suspensão. É assim que a tela de avisos e o Início sabem **quais** consultas daquele paciente foram canceladas por ela. **Não** deduza isso por "canceladas dentro do intervalo", porque isso pegaria também as canceladas por outro motivo.
- `Reminder`: acrescentar `suspensionId?`, `seenAt?`, `calledAt?`, `calledById?`. `ReminderKind` ganha `ATENDIMENTO_SUSPENSO`. Esse aviso é **um por paciente** e fica **sem `appointmentId`**, porque o paciente pode ter duas consultas no intervalo.

### Fluxo da recepção

1. Na agenda, o botão **"Suspender atendimento"** abre `/admin/agenda/suspender?dia=AAAA-MM-DD`, com o dia já escolhido.
2. Formulário: **Dia**, **Das** e **Às** (campos de hora). Atalho **"Dia todo"** (00h00 às 23h59). **Não crie** os atalhos Manhã, Tarde e Noite: dependem de horários que a clínica ainda vai informar. Deixe o código preparado para atalhos configuráveis, sem implementar. Valide: fim depois do início, mesmo dia e intervalo que não esteja inteiro no passado. **Nenhum campo é obrigatório além desses.**
3. **Confirmação em página própria** (sem pop-up): lista as consultas ativas (AGENDADA ou CONFIRMADA) que **ainda não começaram** (`startsAt > agora`) e que **encostam** no intervalo (`início da consulta < fim da suspensão` e `fim da consulta > início da suspensão`). Mostra nome do paciente e horário de cada uma, "X consultas, Y pacientes" e quantos desses pacientes não têm lembretes ativados. Botões "Confirmar e avisar os pacientes" e "Voltar". **Consultas que já começaram não são canceladas nem avisadas**, mesmo que ninguém tenha marcado a presença delas (se a recepção suspende às 10h um intervalo das 8h às 18h, as das 8h às 10h ficam como estão).
4. **Confirmar** roda **uma transação sob `travarAgenda`** (etapa 3):
   - Se já existir suspensão **ativa com o mesmo `startsAt` e `endsAt`**, não cria outra nem novos avisos: só mostra a existente. Isso protege o clique duplo e duas confirmações simultâneas.
   - **Recalcula a lista de consultas dentro da transação**, com o mesmo critério da página de confirmação (ativas, `startsAt > agora`, encostando no intervalo). A lista mostrada na confirmação é só uma prévia: entre a tela e o clique, uma consulta pode ter sido marcada, cancelada ou começado. As contagens da auditoria e da tela de avisos vêm dessa lista recalculada.
   - Cria a suspensão e cancela essas consultas, preenchendo `suspensionId` (apenas essas ocorrências: uma série semanal perde só esses dias).
   - Cria **um** `Reminder` `ATENDIMENTO_SUSPENSO` por paciente, mesmo que ele tenha duas consultas no intervalo: `dedupeKey` = `suspensao:{suspensionId}:{patientId}`, `scheduledFor` = agora.
   - Registra auditoria `atendimento.suspender` (intervalo e contagens, sem telefone).
   - Depois da resposta, `after(enviarAvisosAgora)`.
   - **Não** enfileira também o aviso `CANCELADA` comum dessas consultas: o paciente não pode receber duas mensagens.
5. Redireciona para a tela de avisos da suspensão.

### Bloqueio de novas marcações

- `criarConsulta` e `remarcarConsulta` recusam um horário que encoste em suspensão ativa (erro `suspenso`: "Neste horário a clínica não terá atendimento."), sob `travarAgenda`.
- `criarSerie`: se **alguma** data cair em suspensão ativa, a série **inteira é recusada** e a tela mostra quais datas caem nela (padrão provisório da pendência 15.B).
- **"Reabrir"** (página de confirmação própria, sob `travarAgenda`) preenche `reopenedAt`, libera novas marcações e é auditado. **Não** restaura consultas já canceladas e **não** envia aviso.

### Texto do aviso

Título: nome da clínica. Corpo: "Olá, {Nome}. A {clínica} não terá atendimento {quando}. {Sua consulta foi cancelada | Suas consultas foram canceladas}. Para marcar outro dia, ligue para a clínica." mais `FINAL_CONTRA_GOLPES`. `{quando}` vem do intervalo da suspensão: "na quarta-feira, 3 de dezembro" (dia todo) ou "na quarta-feira, 3 de dezembro, das 8h às 12h". A quantidade de consultas vem das consultas do paciente com aquele `suspensionId`. Sem link e sem profissional. Para paciente com responsável, use a terceira pessoa (etapa 4).

No job (`src/features/lembretes/job.ts`), o tipo `ATENDIMENTO_SUSPENSO` **sai antes** da checagem `if (!appointment) return "consulta removida"`, **junto com os tipos de série** (`DE_SERIE`): como não tem `appointmentId`, senão o aviso seria ignorado. Ele só é ignorado se o paciente estiver removido. Atualize `textos.ts`, `textos.test.ts` e `ROTULO_DO_TIPO`. Deve ser testado com consulta cancelada e sem `appointmentId`.

### Recado dentro do aplicativo

- Em **`/inicio`**, enquanto a consulta cancelada ainda não aconteceu, um bloco em destaque, montado a partir das consultas do paciente com `suspensionId`: "Sua consulta de quarta-feira, 3 de dezembro, às 9h foi cancelada porque a clínica não terá atendimento. Para marcar outro dia, ligue para a clínica.", com o botão "Ligar para a clínica". Sem isso, quem não ativou o push abriria o app e veria só "Você não tem consulta marcada", sem explicação.
- **Marcar `seenAt`** no `Reminder` daquele paciente e daquela suspensão quando ele abre o Início com o recado na tela, **sem exigir toque**. Isso é o "ciente". Faça por Server Action disparada pelo cliente, e não por escrita durante a renderização.
- Se for simples, use o mesmo mecanismo para cancelamentos comuns (`CANCELADA`, `SERIE_CANCELADA`). O requisito obrigatório é a suspensão.

### Tela de avisos: `/admin/agenda/suspensoes/[id]`

Cabeçalho com o intervalo, contagem por situação, botões "Atualizar" e "Reabrir". **Sem atualização automática.** Cada paciente aparece **em uma só lista**, pela precedência **`seenAt` > `calledAt` > status do aviso**:

1. **Precisa ligar** (destaque): sem `seenAt` nem `calledAt`, e o `Reminder` em `SEM_DESTINO` ou `FALHOU` (já esgotadas as tentativas). Mostra nome, a consulta cancelada (horário) e o(s) telefone(s) completo(s): **responsáveis primeiro, com o nome de cada um**, depois o do paciente. Botão **"Ligar"** (`tel:`) e botão **"Já liguei"**, que grava `calledAt` e `calledById`, audita (sem telefone) e tira a pessoa da lista de pendentes.
2. **Enviando…**: sem `seenAt` nem `calledAt`, e o `Reminder` em `PENDENTE` ou `ENVIANDO`.
3. **Enviado, ainda não visto**: sem `seenAt` nem `calledAt`, e o `Reminder` em `ENVIADO`. Também com "Ligar" e "Já liguei".
4. **Ciente**: `seenAt` preenchido (mesmo que o envio tenha falhado: se ele viu, viu).
5. **Avisado por telefone**: `calledAt` preenchido e `seenAt` vazio.
6. **Não enviado**: o `Reminder` está `IGNORADO` (por exemplo, paciente desativado ou removido depois da suspensão). Aparece no fim, com o motivo, para nenhum paciente sumir da tela.

Texto de ajuda: "Enviado" quer dizer que o serviço de notificação do celular aceitou o aviso, **não** que ele apareceu (celular desligado ou sem internet por mais de 24 h perde o aviso; nenhum push dá confirmação de leitura). "Ciente" só aparece quando o paciente abre o aplicativo.

**Lista `/admin/agenda/suspensoes`** (menu "Atendimento suspenso"): suspensões futuras e passadas, com "Ver avisos" e "Reabrir". A tela precisa funcionar no celular da recepção (padrão `tabela-empilhada`). O telefone completo aparece só para o admin e nunca vai para log nem auditoria.

### Testes

Integração:
- cancela só o que encosta e **só o que ainda não começou**;
- um aviso por paciente mesmo com duas consultas, e `suspensionId` preenchido nas duas;
- aviso `ATENDIMENTO_SUSPENSO` sem `appointmentId` **é enviado**, não ignorado;
- duas confirmações simultâneas do mesmo intervalo criam uma só suspensão e um só aviso por paciente;
- uma consulta marcada depois da página de confirmação e antes do clique também é cancelada (lista recalculada na transação);
- uma consulta marcada ao mesmo tempo que a suspensão não nasce dentro do intervalo (`travarAgenda`);
- bloqueia `criarConsulta` e `remarcarConsulta`; `criarSerie` recusa a série inteira e informa as datas;
- reabrir não restaura;
- precedência das listas e o caso `IGNORADO`;
- "Já liguei".

E2E: o admin suspende, o paciente vê o recado no Início, o "ciente" aparece para o admin. Para o "Precisa ligar", siga o padrão provisório da pendência 15.A.

## 9. Lembretes — pendente

O dono do projeto vai detalhar os lembretes em outra conversa. Até lá:

- Só existem os canais `console` e `webpush`. **Não mexa no comportamento do `ConsoleChannel`** (só a adaptação de tipo da etapa 4), em antecedências, na fila nem nos textos dos lembretes comuns.
- Implemente só o que este documento pede: o texto de suspensão, a terceira pessoa para paciente com responsável e o recado dentro do app.
- Em Admin → Lembretes, mantenha a tabela de registro e atualize os rótulos dos novos tipos.

## 10. Documentação

Cada etapa atualiza a documentação do que mexeu. A **etapa 7** faz a varredura final e fecha o que sobrou:

- **README**: descrição do produto, entrada do paciente (código da clínica e roteiro de instalar o app antes de digitar o código), tabela de variáveis (sem `SMS_PROVIDER` e `SMS_FILE_PATH`), seção de canais (só `console` e `webpush`), "Rodar no computador" (sem profissionais no seed), publicação, "Decisões que vale conhecer" (sessão de 180 dias renovável com a nota de N−1 a N dias, sem limite de lotação, responsáveis, suspensão) e a correção sobre "quem aparece em destaque".
- **`docs/requisitos.md`**: RF01 (entrada pelo código da clínica; responsáveis), RF02 (canais), agenda (sem profissional, suspensão), RNF01 (dados do responsável), RNF02 (novas telas) e "O que ainda falta" (sem provedor de SMS).
- `.env.example`, `.env.test`, `deploy/oracle/.env.example`, `deploy/oracle/README.md`.
- Este documento fica em `docs/superpowers/specs/` como registro das decisões.

## 11. Ordem das etapas (um commit por etapa)

1. **Entrada só com o código da clínica** (seção 3).
2. **Sessão de 180 dias renovável** (seção 4).
3. **Sem profissionais, salas e limite** (seção 5).
4. **Responsáveis** (seção 6).
5. **Quem ativou os lembretes** (seção 7).
6. **Suspender atendimento e tela de avisos** (seção 8).
7. **Documentação final** (seção 10).

## 12. Fora do escopo

- Provedor real de SMS, canal WhatsApp e segundo fator da equipe.
- Atalhos Manhã, Tarde e Noite (aguardam os horários da clínica).
- Suspender vários dias seguidos de uma vez (recesso): por ora, repete-se a ação por dia.
- Detalhes dos lembretes (seção 9).

## 13. Decisões do construtor (não do dono do projeto)

Tomadas pelo construtor, que as revisa junto com o dono do projeto:

- Botão **"Dia todo"** mantido como único atalho da suspensão.
- Campos de WhatsApp da clínica ficam **opcionais**, e não removidos.
- Limite por IP: **20 tentativas erradas em 15 minutos**, contando só as erradas.
- **No máximo 3 responsáveis** por paciente, e o celular de um responsável não pode ser o do próprio paciente.
- "Ciente" marcado ao abrir o app, sem toque.
- Cookie do paciente de 400 dias, com renovação no banco no máximo uma vez a cada 24 h.
- Campo **"Como chegar à recepção"** em Configurações.
- Nomes: **Responsável**, **Equipe**, **Suspender atendimento**.
- Texto dos avisos em terceira pessoa para paciente com responsável.
- Trava global da agenda (`travarAgenda`) no lugar da trava por profissional.
- `PushSubscription` por paciente, com `viaPhone`, e o botão "Encerrar sessões deste responsável".
- Migration da etapa 3 apaga (sem reatribuir) o que os profissionais criaram; conferida à mão, sem teste automático.
- Limite por IP sem atomicidade total (pode passar um pouco de 20 com erros simultâneos).
- Responsável novo só recebe push depois de abrir o app; até lá, cai em "Precisa ligar".
- Regra "Número que perde o acesso": sessão reapontada para outro paciente do número em vez de apagada, e código invalidado só quando o número não alcança mais ninguém.
- `encerrarSessoes` do paciente só pelo celular próprio; sem celular próprio, o botão não aparece.
- Nome completo em "Quem é você?" quando dois primeiros nomes se repetem.

## 14. O que seria um fracasso

- O paciente não conseguir entrar em produção (login quebrado por causa da remoção do SMS) ou o app não subir por variável de ambiente removida.
- O Wi-Fi da clínica bloquear a entrada de todos os pacientes por causa do limite por IP.
- Cancelar consultas sem avisar e sem mostrar a lista de quem a recepção precisa ligar, ou o aviso da suspensão ser descartado pelo job por não ter consulta ligada.
- Cancelar uma consulta que já começou, ou uma consulta nascer dentro de um intervalo suspenso.
- Um responsável ver consultas de quem não é paciente dele, **continuar vendo depois de removido ou depois de perder o celular**, ou `encerrarSessoes` derrubar o responsável de outros pacientes, ou o casal que divide o número perder o push dos dois.
- Telefone completo em log ou auditoria, ou código de entrada legível em qualquer lugar.
- O paciente receber o mesmo aviso duas vezes.
- A tela de entrada passar a revelar se um número é de paciente.
- O idoso, ao abrir o app, ver "Você não tem consulta marcada" sem saber que a consulta foi cancelada, ou ir a um dia que a série "pulou" sem aviso.

## 15. Decisões pendentes do dono do projeto

Estas duas mudam o comportamento dos lembretes. **Enquanto ele não decidir, siga o padrão provisório** e deixe o código fácil de trocar.

### 15.A — Como o e2e prova a situação "Precisa ligar"

O `.env.test` usa `NOTIFICATION_CHANNEL="console"`, e o `ConsoleChannel` sempre devolve "enviado". Opções:

1. **`ConsoleChannel` passa a devolver `no_destination`** quando o paciente não tem aparelho. Mexe em um canal (área da seção 9) e pode quebrar e2e atuais.
2. **E2E com `webpush` sem chave privada**, para o aviso cair em `FALHOU`. Muda o canal de todos os e2e.
3. **Padrão provisório (recomendado): não mexer em canal.** O e2e **prepara a suspensão, as consultas canceladas (com `suspensionId`) e os `Reminder` direto no banco**, pelo cenário (`e2e/cenario.ts`), em estados fixos (`SEM_DESTINO`, `FALHOU`, `ENVIADO`, com e sem `seenAt`), e só então abre a **tela** de avisos. **Não** monte esse cenário suspendendo pela tela e alterando os avisos depois: o `after(enviarAvisosAgora)` com o canal console marcaria tudo como `ENVIADO` e correria junto com o preparo do banco. O fluxo "admin suspende pela tela" é um teste e2e separado, que confere a suspensão, o recado no Início e o "ciente", sem depender do estado do envio. Os testes de integração cobrem o job com canal injetado (`new WebPushChannel(null)` resulta em falha; `WebPushChannel` com um envio falso e nenhuma inscrição resulta em `no_destination`).

**Decidido em 2026-11-28: opção 3** (padrão provisório mantido). Os riscos aceitos estão em "Foco de revisão" no plano (`docs/superpowers/plans/2026-11-27-ajustes-clinica.md`), para a revisão final conferir.

### 15.B — Série semanal que atravessa uma suspensão

`criarSerie` hoje é "tudo ou nada" quando há conflito. O aviso `SERIE_CRIADA` diz "toda terça, de X a Y": se a série pulasse um dia suspenso, o paciente iria nesse dia sem saber. Opções:

1. **Pular as datas** e acrescentar "menos {datas}" ao texto de `SERIE_CRIADA`. Mexe em texto de lembrete comum.
2. **Padrão provisório (recomendado): recusar a série inteira** e mostrar quais datas caem na suspensão, no mesmo espírito do "tudo ou nada" de hoje. A recepção cria a série depois do dia suspenso, ou reabre a suspensão. Nenhum texto muda.
3. Pular sem avisar o paciente: **não aceitável**.

**Decidido em 2026-11-28: opção 1.** Motivo: uma série vai até 26 semanas, e a clínica deve cadastrar suspensões com antecedência (feriados, eventos); com a recusa inteira, toda série nova que passasse pelo dia suspenso seria recusada até lá. A série pula as datas suspensas e o resumo do `SERIE_CRIADA` termina com ", menos {datas}" (só as que caem entre a primeira e a última consulta). A série só é recusada se todas as datas caírem em suspensão.
