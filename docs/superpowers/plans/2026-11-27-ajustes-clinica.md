# Ajustes depois da conversa com a clínica — plano de implementação

> **Para agentes:** use superpowers:executing-plans (ou subagent-driven-development) e siga tarefa por tarefa. Passos com checkbox (`- [ ]`).

**Objetivo:** aplicar as decisões de `docs/superpowers/specs/2026-11-27-ajustes-apos-conversa-com-a-clinica-design.md`: entrada só pelo código da clínica, sessão de 180 dias renovável, fim de profissionais/salas/lotação, responsáveis, quem ativou os lembretes e suspensão de atendimento.

**Arquitetura:** mesmo desenho de hoje (Next 16 App Router, Server Actions, Prisma 7 + Postgres, regras de negócio puras/`Result` em `src/features/*`, borda HTTP em `src/features/auth/http.ts`). Cada tarefa abaixo é **uma etapa do spec e um commit**.

**Tecnologia:** Next 16.4, React 19.3, Prisma 7.10 (`@prisma/adapter-pg`), Zod 4, Vitest 5 (integração em `simplefisio_test`), Playwright + axe.

**Spec:** `docs/superpowers/specs/2026-11-27-ajustes-apos-conversa-com-a-clinica-design.md` (vale sobre README, requisitos e specs anteriores).

## Restrições globais

- Antes de escrever código de Next, consultar `node_modules/next/dist/docs/` (proxy em `src/proxy.ts`, `PageProps`, cookies só em Server Action/Route Handler/proxy).
- Branch `feat/ajustes-clinica` (a partir de `chore/oracle-deploy`). Um commit por etapa, mensagem em inglês (`feat:`, `fix:`, `chore:`, `docs:`, `test:`).
- Fim de cada etapa: `pnpm lint && pnpm typecheck && pnpm test`. Depois de migration: `pnpm db:test:prepare`. Etapas 1 a 6: também `pnpm test:e2e`.
- Migrations novas, nunca editar as antigas. Dados atuais são fictícios: pode apagar colunas/linhas. Atualizar `prisma/seed.ts`.
- Do paciente: só nome e celular (+ responsáveis: nome e celular). Telefone completo nunca em log/auditoria (`maskPhoneForLog`). Código só como hash. Textos de aviso sem link, sempre com `FINAL_CONTRA_GOLPES`. Fuso `America/Sao_Paulo`.
- Paciente idoso: letra grande, botões ≥ 56 px, uma ação por tela, confirmação em página própria (sem pop-up), telas do paciente passando no axe. Tudo em pt-BR simples.
- Não mexer em antecedências (24 h e 2 h), fila, textos dos lembretes comuns (exceto a terceira pessoa da etapa 4) nem no comportamento do `ConsoleChannel` (exceto a adaptação de tipo da etapa 4).
- Vocabulário: "Responsável" (recepção), "Você acompanha" (app), "Equipe", "Suspender atendimento", "Atendimento suspenso". Nunca "gestor" nem "interditar".
- Cada etapa atualiza a documentação do que mexeu (README, `.env.example`, `.env.test`, `deploy/oracle/*`, `docs/requisitos.md`).

## Foco de revisão

Situações que o spec implica, que nenhum teste "natural" cobre e que mais podem machucar alguém. Cada uma tem teste na tarefa dona:

1. **Wi-Fi da clínica, muitos idosos entrando certo pelo mesmo IP** → nunca bloqueia. Teste na Tarefa 1: 25 entradas certas seguidas do mesmo IP passam.
2. **Deploy antigo com `SMS_PROVIDER=console` no `.env`** → o app sobe (o esquema do `env.ts` ignora chaves desconhecidas). Teste na Tarefa 1: `env` carrega com `SMS_PROVIDER` presente.
3. **Cuidador com dois acompanhados de mesmo primeiro nome** → "Quem é você?" mostra nome completo nesses dois. Teste puro na Tarefa 4 (`rotulosDaEscolha`).
4. **Suspensão confirmada às 10h para 8h–18h** → consulta das 9h (já começou) não é cancelada nem avisada. Teste na Tarefa 6.
5. **Responsável removido de A, mas com sessão aberta vendo A e push ativo** → perde sessão em A (reapontada para B se houver) e para de receber push de A. Teste na Tarefa 4.

### Riscos aceitos na decisão 15.A (revisão final: conferir)

O e2e de "Precisa ligar" grava a suspensão, as consultas e os avisos direto no banco (`e2e/cenario.ts --suspensao`) e não passa pelo envio. Com isso:

1. **Nenhum e2e prova que uma falha de envio vira "Precisa ligar".** Quem prova o caminho job → `SEM_DESTINO`/`FALHOU` são só os testes de integração (`avisos.int.test.ts`: `WebPushChannel(null)` → `FALHOU`, envio falso sem inscrição → `SEM_DESTINO`). Uma mudança em `registrarResultado` (`job.ts`) ou em `SITUACAO_DO_ENVIO` (`suspensao/regras.ts`) só é pega por eles: não os apague nem afrouxe.
2. **O cenário pode divergir do código.** Ele monta os avisos à mão (status, `sentAt`, `seenAt`, `error`). A chave já vem de `chaveSuspensao`, mas se o job passar a gravar outro campo de que a tela dependa, o cenário continua "passando" com dados que o sistema não produz. Mudou o que o job grava num aviso de suspensão? Atualize `criarSuspensao` em `e2e/cenario.ts`.
3. **O canal `console` sempre "envia".** No fluxo real do e2e (admin suspende pela tela) o aviso fica "Enviado". O teste confere que ele chega a "Enviado, ainda não visto" (e não a "Não enviado"), o que pega o aviso descartado por não ter consulta ligada; mas a demonstração no notebook com `console` nunca mostra "Precisa ligar".
4. **"Enviado" não é "entregue".** Nenhum teste cobre push real (iPhone, Android em economia de bateria, celular desligado por mais de 24 h). Conferir à mão num aparelho real antes do uso na clínica.
5. **"Ciente" depende de JavaScript.** É gravado por Server Action no `useEffect` do Início. Sem JavaScript, o paciente vê o recado mas fica em "Enviado, ainda não visto" (falha segura: a recepção liga).

---

## Textos dos avisos para revisão do dono do projeto (etapa 4 e 6)

`{clínica}` = `clinicName`; `{Nome}` = primeiro nome do paciente (regra do mínimo de dados, já em `textos.ts`); `{quando}` = "amanhã, sexta-feira, 20 de novembro, às 14h" (função `quando` atual); `{resumo}` = resumo da série; `{quando da suspensão}` = "na quarta-feira, 3 de dezembro" (dia todo) ou "na quarta-feira, 3 de dezembro, das 8h às 12h". Todos terminam com o mesmo final:

> Para ver os detalhes, abra o aplicativo pelo ícone na tela do seu celular. A clínica nunca pede dinheiro, Pix ou senhas.

**Saudação.** Sem responsável: "Olá, {Nome}." No início do corpo. Com responsável: **sem saudação** (o nome já aparece no corpo, em terceira pessoa).

| Tipo | Sem responsável (como hoje, depois de "Olá, {Nome}.") | Com responsável (terceira pessoa) |
| --- | --- | --- |
| `LEMBRETE` | Lembrete da {clínica}: você tem consulta {quando}. | Lembrete da {clínica}: a consulta de {Nome} é {quando}. |
| `CRIADA` | A {clínica} marcou uma consulta para você: {quando}. | A {clínica} marcou uma consulta para {Nome}: {quando}. |
| `REMARCADA` | A {clínica} mudou o dia da sua consulta. Agora ela é {quando}. | A {clínica} mudou o dia da consulta de {Nome}. Agora ela é {quando}. |
| `CANCELADA` | A {clínica} cancelou sua consulta de {quando}. Para marcar outro dia, ligue para a clínica. | A {clínica} cancelou a consulta de {Nome} de {quando}. Para marcar outro dia, ligue para a clínica. |
| `SERIE_CRIADA` | A {clínica} marcou suas consultas: {resumo}. | A {clínica} marcou as consultas de {Nome}: {resumo}. |
| `SERIE_CANCELADA` | A {clínica} cancelou suas consultas {resumo}. Para marcar outro dia, ligue para a clínica. | A {clínica} cancelou as consultas de {Nome} {resumo}. Para marcar outro dia, ligue para a clínica. |
| `ATENDIMENTO_SUSPENSO` (1 consulta) | A {clínica} não terá atendimento {quando da suspensão}. Sua consulta foi cancelada. Para marcar outro dia, ligue para a clínica. | A {clínica} não terá atendimento {quando da suspensão}. A consulta de {Nome} foi cancelada. Para marcar outro dia, ligue para a clínica. |
| `ATENDIMENTO_SUSPENSO` (2+) | … Suas consultas foram canceladas. … | … As consultas de {Nome} foram canceladas. … |

Exemplo completo com responsável: "Lembrete da Clínica Escola: a consulta de Maria é amanhã, sexta-feira, 20 de novembro, às 14h. Para ver os detalhes, abra o aplicativo pelo ícone na tela do seu celular. A clínica nunca pede dinheiro, Pix ou senhas."

Ponto para o dono decidir: primeiro nome ou nome completo na terceira pessoa (um cuidador de duas "Marias" não distingue o aviso). **Padrão do plano: primeiro nome** (regra atual do mínimo de dados).

Recado no Início (etapa 6, dentro do app, não é push): "Sua consulta de quarta-feira, 3 de dezembro, às 9h foi cancelada porque a clínica não terá atendimento. Para marcar outro dia, ligue para a clínica." Entrando por responsável: "A consulta de {Nome} de quarta-feira, 3 de dezembro, às 9h foi cancelada porque a clínica não terá atendimento. Para marcar outro dia, ligue para a clínica."

---

### Tarefa 1: Entrada só com o código da clínica (etapa 1)

**Arquivos:**
- Apagar: `src/features/auth/sms/` (todos), `src/features/lembretes/canais/sms.ts`, `src/features/lembretes/canais/whatsapp.ts`.
- Migration nova `prisma/migrations/<ts>_codigo_so_da_clinica/` + `prisma/schema.prisma`: apaga `OtpChallenge.origin`, o enum `OtpOrigin` e o índice `[phone, origin, createdAt]`; cria `@@index([phone, createdAt])`; `ClinicSettings.officialWhatsapp` e `whatsappGreeting` passam a `String?`.
- Modificar: `src/lib/env.ts` (sem `SMS_*`; `NOTIFICATION_CHANNEL: z.enum(["console","webpush"])`), `src/features/auth/otp.ts`, `src/features/auth/limites.ts`, `src/features/auth/actions.ts`, `src/features/lembretes/canais/{index,tipos}.ts`, `src/app/(paciente)/entrar/{page,FormularioTelefone}.tsx`, `src/app/(paciente)/entrar/codigo/{page,FormularioCodigo}.tsx`, `src/app/(paciente)/e-a-clinica/page.tsx`, `src/app/(paciente)/falar/page.tsx`, `src/components/ContatosDaClinica.tsx`, `src/app/(equipe)/admin/configuracoes/page.tsx` (WhatsApp opcional; ajuda de `diasDeSessao` sem SMS), `src/features/configuracoes/{actions,atualizar}.ts`, `src/features/pacientes/actions.ts` (roteiro), `src/app/(equipe)/admin/lembretes/page.tsx` (`NOME_DO_CANAL`), `playwright.config.ts` (sem `SMS_*`), `.env.example`, `.env.test`, `deploy/oracle/.env.example`, `deploy/oracle/README.md`, `README.md`.
- Criar: `e2e/codigo.ts` (processo tsx que gera o código da clínica, no molde de `e2e/cenario.ts`).
- Testes: `src/features/auth/otp.int.test.ts`, `src/features/auth/limites.int.test.ts`, `src/features/cadastros.int.test.ts`, `src/features/pacientes/lgpd.int.test.ts`, `src/features/lembretes/canais/webpush.int.test.ts` (sai o bloco dos stubs), `src/test/db.ts`, `e2e/apoio.ts`, `e2e/entrada.spec.ts`, `e2e/admin.spec.ts`.

**Interfaces:**
- Produz `limites.ts`:
  - `LIMITES.codigoPorIp = { max: 20, windowMs: 15 * MINUTO }`; saem `otpPorTelefone` e `otpPorIp`.
  - `cabeNoLimite(chave: string, regra: RegraDeLimite, agora?: Date): Promise<boolean>` — só conta, não grava.
  - `cabeNoLimitePorIp(prefixo: string, ip: string | null, regra: RegraDeLimite, agora?: Date): Promise<boolean>` — `true` quando `ip === null`.
  - Comentário: conferir sem registrar e registrar só ao errar não é atômico; erros simultâneos podem passar um pouco de 20; aceito porque o limite de 5 por código protege o código.
- Produz `otp.ts`:
  - `verifyOtp(input: { phone: string; code: string; ip: string | null }, deps?: { agora?: Date }): Promise<VerifyOtpResult>`, com `VerifyOtpResult` ganhando `{ status: "rate_limited" }`. Ordem: `cabeNoLimitePorIp("codigo:ip", …)` → se não cabe, `rate_limited`; confere; qualquer resultado diferente de `ok` chama `consumirLimitePorIp("codigo:ip", ip, LIMITES.codigoPorIp, agora)`.
  - `desafiosAtivos` vira "o desafio mais recente não consumido e não vencido do telefone" (sem `ORIGENS`).
  - Saem `requestOtp`, `otpSmsText`, `enviarSms`, `OTP_VALIDADE_MIN`, `RequestOtpResult`. Ficam `issueClinicCode`, `invalidateClinicCodes`, `clinicCodeStatus` (sem filtro de `origin`), `pacientesDoTelefone`.
- Produz `actions.ts`: `informarTelefone(_: EstadoFormulario, formData: FormData)` (substitui `pedirCodigo` e `informarCodigoDaClinica`; grava cookie e vai para `/entrar/codigo`, sem consultar se o número é de paciente). Sai `reenviarCodigo`. Em `conferirCodigo`, `rate_limited` → `"Muitas tentativas. Espere 15 minutos e tente de novo, ou ligue para a clínica."`; demais erros → `ERRO_CODIGO` (texto atual, trocando "peça um novo código" por "ligue para a clínica e peça um novo código").
- Produz `pacientes/actions.ts`: `ROTEIRO_DA_RECEPCAO = "1) Peça para o paciente instalar o aplicativo na tela inicial. 2) Peça para abrir o aplicativo pelo ícone. 3) Só então digitar o celular e o código."`, anexado a `avisoDoCodigo`.
- Produz `e2e/apoio.ts`: `codigoDaClinica(telefoneE164: string): Promise<string>` (roda `pnpm exec tsx e2e/codigo.ts <telefone>` e lê a última linha) e `entrarComoPaciente(page, telefoneDigitado, nome?)` que gera o código antes de abrir `/entrar`. Sai `ultimoCodigo` e `pedirCodigo` vira `informarTelefone(page, digitado)` clicando "Continuar".

Telas (textos fixos do spec):
- `/entrar`: "Digite o número do seu celular. Para entrar, você precisa de um código que a recepção da clínica entrega para você." Um botão "Continuar"; abaixo `BotaoLigar` variante secundária; mantêm-se os três links.
- `/entrar/codigo`: título "Digite o código", "Digite o código que a clínica passou para este número", telefone em destaque, campo de 6 números (`autocomplete="one-time-code"`, ajuda "O código da clínica vale por 24 horas."), "Trocar o número", e "Não tem o código ou ele venceu? Ligue para a clínica e peça um novo código." com `BotaoLigar` secundário. Sem `?origem`.
- `/e-a-clinica`: item vira "Pede senha ou o código de 6 números que a recepção entrega a você." Bloco do WhatsApp e "ou a mensagem" só com `officialWhatsapp`.
- `/falar`: botão e linha do WhatsApp só com `officialWhatsapp`. `BotaoWhatsapp` devolve `null` sem número.
- Configurações: WhatsApp e mensagem opcionais (vazio → `null`; preenchido → `parsePhoneBR` e `min(2)`), mensagem sem `required`.

- [ ] **Passo 1: testes que falham** em `limites.int.test.ts` e `otp.int.test.ts`:
  - `cabeNoLimite não grava evento` — chama 30 vezes, `rateLimitEvent.count()` continua 0.
  - `entradas certas não gastam o limite por IP` — 25 pacientes/códigos, 25 `verifyOtp` certos com `ip: "10.0.0.1"`, todos `ok`.
  - `bloqueia o IP depois de 20 erradas em 15 minutos` — 20 erradas (telefones diferentes) → a 21ª, mesmo com código certo, é `rate_limited`; com `agora` + 15 min + 1 ms volta a `ok`.
  - `código vencido conta como errado` — e `ip: null` nunca bloqueia.
  - Remover os cenários de SMS de `otp.int.test.ts`; manter os de uso único, 24 h, 5 tentativas e "uma mensagem para tudo".
- [ ] **Passo 2:** `pnpm test src/features/auth` → FALHA (funções inexistentes).
- [ ] **Passo 3:** migration (`pnpm prisma migrate dev --create-only --name codigo_so_da_clinica`, conferir SQL), schema, `otp.ts`, `limites.ts`, `actions.ts`, `env.ts`, canais, telas, configurações, `ContatosDaClinica`, apagar `sms/`. `NOME_DO_CANAL` só `console` e `webpush`.
- [ ] **Passo 4:** `pnpm db:test:prepare && pnpm test` → PASSA.
- [ ] **Passo 5:** e2e: `e2e/codigo.ts`, `apoio.ts`, `entrada.spec.ts` ("entra com o código da clínica", "Quem é você?" pelo código, máscara + "Continuar"; número desconhecido também chega a "Digite o código"), `admin.spec.ts` (fluxo que lia `.e2e/sms.json`). Conferir que o roteiro aparece depois de cadastrar.
- [ ] **Passo 6:** docs: README (entrada, roteiro da recepção, variáveis, canais), `.env.example`, `.env.test`, `deploy/oracle/.env.example`, `deploy/oracle/README.md`, RF01/RF02 em `docs/requisitos.md`.
- [ ] **Passo 7:** `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` → tudo verde.
- [ ] **Passo 8:** commit `feat: sign patients in only with the clinic code`.

### Tarefa 2: Sessão do paciente de 180 dias, renovável (etapa 2)

**Arquivos:**
- Migration `<ts>_sessao_180_dias`: `patientSessionDays` default 180 (e `UPDATE` da linha existente para 180).
- Modificar: `src/features/auth/sessao.ts`, `src/features/auth/http.ts`, `prisma/seed.ts`, `src/app/(equipe)/admin/configuracoes/page.tsx`, README.
- Teste: `src/features/auth/sessao.int.test.ts`.

**Interfaces:**
- `NovaSessao = { token: string; expiresAt: Date; cookieExpiresAt: Date }`. Paciente: `cookieExpiresAt = agora + 400 dias` (`COOKIE_PACIENTE_DIAS = 400`); equipe: `cookieExpiresAt = expiresAt`. `setSessionCookie` usa `cookieExpiresAt`.
- `PATIENT_SESSION_DIAS_PADRAO = 180`; `RENOVAR_APOS_HORAS = 24`.
- `resolveSession(token, agora)`: sessão de paciente válida com `lastSeenAt < agora − 24 h` → `db.session.updateMany({ where: { id, lastSeenAt: { lt: agora − 24 h } }, data: { lastSeenAt: agora, expiresAt: agora + dias } })`. Dentro de 24 h, nenhuma escrita. Equipe intocada.
- Configurações: rótulo "Dias sem abrir o aplicativo até pedir um novo código"; ajuda "Se o paciente ficar esse tempo sem abrir o aplicativo, a recepção precisa gerar um novo código para ele."

- [ ] **Passo 1: testes que falham:** `renova expiresAt quando a última visita passou de 24 h`, `não grava nada dentro de 24 h` (`updatedAt`/`lastSeenAt` iguais), `vence depois de N dias sem uso` (N = `patientSessionDays` configurado em 3; abre no dia 0, some no dia 3 + 1 min), `sessão da equipe continua 8 h fixas`, `cookie do paciente vale 400 dias`.
- [ ] **Passo 2:** `pnpm test src/features/auth/sessao` → FALHA.
- [ ] **Passo 3:** implementar; migration; seed com 180.
- [ ] **Passo 4:** `pnpm db:test:prepare && pnpm test` → PASSA.
- [ ] **Passo 5:** README "Decisões que vale conhecer": 180 dias sem abrir, renovação a cada 24 h, vale entre N−1 e N dias; testar em iPhone real (roteiro da etapa 1).
- [ ] **Passo 6:** `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`.
- [ ] **Passo 7:** commit `feat: keep patient sessions for 180 days of inactivity`.

### Tarefa 3: Sem profissionais, salas e limite por horário (etapa 3)

**Arquivos:**
- Migration `<ts>_sem_profissionais_e_salas` (criada com `--create-only` e completada à mão, nesta ordem):
  1. `DELETE` dos agendamentos sobrepostos do mesmo paciente com `status <> 'CANCELADA'`, mantendo o de `createdAt` mais antigo (self-join com `tstzrange && tstzrange` e `a."createdAt" > b."createdAt"` ou, em empate, `a.id > b.id`).
  2. `DROP CONSTRAINT appointment_patient_professional_no_overlap`; `DROP INDEX "Appointment_professionalId_startsAt_idx"`; `DROP COLUMN "professionalId", "roomId"`; `DROP TABLE "Room"`.
  3. `DELETE FROM "Appointment"` e `"AppointmentSeries"` com `createdById` de `PROFISSIONAL`; `DELETE FROM "User" WHERE role = 'PROFISSIONAL'`.
  4. `ALTER TYPE "Role" RENAME TO "Role_old"`; `CREATE TYPE "Role" AS ENUM ('ADMIN')`; `ALTER TABLE "User" ALTER COLUMN role TYPE "Role" USING role::text::"Role"`; `DROP TYPE "Role_old"`.
  5. `ADD CONSTRAINT appointment_patient_no_overlap EXCLUDE USING gist ("patientId" WITH =, tstzrange("startsAt","endsAt",'[)') WITH &&) WHERE (status <> 'CANCELADA')`.
  Também: `DROP COLUMN "User"."displayName"`, `DROP COLUMN "ClinicSettings"."maxPatientsPerSlot"`, `ADD COLUMN "ClinicSettings"."receptionDirections" VARCHAR(200)`.
- Apagar: `src/features/salas/`, `src/app/(equipe)/admin/salas/`, `src/app/(equipe)/profissional/`.
- Mover: `src/app/(equipe)/admin/profissionais/` → `src/app/(equipe)/admin/equipe/` (sem perfil, sem "nome de exibição").
- Modificar: `src/features/agenda/{consultas,status,actions}.ts`, `src/features/equipe/{cadastro,actions}.ts`, `src/features/auth/{sessao,http}.ts` (`role: "ADMIN"`; `INICIO_POR_PERFIL` só admin), `src/components/{AgendaDaEquipe,TabelaDeConsultas,NavEquipe,CascaEquipe}.tsx`, `src/app/(equipe)/admin/agenda/{page,nova/page,[id]/page,[id]/cancelar/page}.tsx`, `src/app/(equipe)/admin/configuracoes/page.tsx`, `src/features/configuracoes/{actions,atualizar}.ts`, `src/app/(paciente)/{inicio,consultas,historico}/page.tsx`, `src/features/pacientes/lgpd.ts` (exportação sem profissional/sala), `prisma/seed.ts`, `src/test/db.ts` (sem `criarProfissional`, `criarSala`, `Room`), `e2e/cenario.ts`, README, `docs/requisitos.md`.
- Testes: `conflito.int.test.ts`, `consultas.int.test.ts`, `regras.test.ts`, `cadastros.int.test.ts`, `lgpd.int.test.ts`, `sessao.int.test.ts`, `job.int.test.ts`, `remarcacao.int.test.ts`, e2e `apoio.ts`, `admin.spec.ts`, `paciente.spec.ts`, `entrada.spec.ts`, `lgpd.spec.ts`.

**Interfaces:**
- `Ator = { userId: string; role: "ADMIN" }`. `StaffSession.role: "ADMIN"`.
- `Conflito = { tipo: "paciente"; startsAt: Date }`; `ErroAgenda` ganha `{ tipo: "suspenso"; datas: Date[] }` só na Tarefa 6.
- `NovaConsulta = { patientId: string; startsAt: Date }`; `NovaSerie = { patientId: string; primeiroDia: string; diasDaSemana: number[]; hora: string; semanas: number }`.
- `travarAgenda(tx: Tx): Promise<void>` — `SELECT pg_advisory_xact_lock(<constante bigint>)::text` (constante nomeada `CHAVE_DA_AGENDA`), exportada para a Tarefa 6. Usada em `criarConsulta`, `criarSerie`, `remarcarConsulta`.
- `NOMES_DAS_RESTRICOES = ["appointment_patient_no_overlap", "23P01"]`. Saem `lotacaoMaxima`, `limitePorHorario`, `conflitoDoIntervalo` com lotação. `buscarConflitos(tx, patientId, intervalos, ignorarId?)` filtra por `patientId`.
- `status.ts`: `Contexto = { agora: Date; startsAt: Date }`; `CANCELADA: sempre` (só admin existe).
- `agendaEntre({ inicio, fim })`; `INCLUIR_NA_AGENDA = { patient: { select: { id, name } } }`; `consultaComDetalhes(id)`; saem `INCLUIR_PROFISSIONAL`, `buscarConsultaDoAtor` (vira `findUnique`), `profissionaisAtivos`.
- `equipe/cadastro.ts`: `NovoUsuario = { name; email; password }` (cria com `role: "ADMIN"`), `EdicaoDeUsuario = { name; email; active }`; `email_em_uso` vale também na edição; "não desativar a própria conta" continua.
- `ClinicSettings.receptionDirections: string | null`; Configurações: campo "Como chegar à recepção" (opcional, até 200, ajuda "Exemplo: Bloco B, térreo."), sai "Pacientes por horário".
- Paciente — Início: cartão "Sua próxima consulta", data por extenso, "Venha à recepção da Fisioterapia." e, se houver, `receptionDirections`. `/consultas` e `/historico` sem "com …".
- Mensagens da agenda: conflito "o paciente já está marcado neste horário"; `dados_invalidos` "O paciente não está mais disponível. Atualize a página."; nova consulta explica "Se alguma data já tiver consulta deste paciente, nenhuma consulta é criada."

- [ ] **Passo 1: testes que falham:** `regras.test.ts` (transições sem perfil), `conflito.int.test.ts`: `recusa o mesmo paciente em horários que se sobrepõem` e `duas gravações simultâneas do mesmo paciente e horário criam uma só` (`Promise.all` de dois `criarConsulta` → um `ok`, um `conflito`, `appointment.count() === 1`); `consultas.int.test.ts`: `aceita vários pacientes no mesmo horário sem limite` (10 pacientes).
- [ ] **Passo 2:** `pnpm test src/features/agenda` → FALHA.
- [ ] **Passo 3:** migration (SQL acima), schema, regras, telas, equipe, seed (só admin "Recepção" + pacientes/consultas fictícios), `src/test/db.ts`.
- [ ] **Passo 4: conferência manual da migration** — banco local com o seed antigo (`git stash` não serve: usar `git worktree` do commit anterior, `pnpm db:migrate && pnpm db:seed`), criar à mão uma sobreposição do mesmo paciente com dois profissionais, voltar à branch e rodar `pnpm db:migrate`. Registrar o resultado abaixo, em "Conferência da migration da etapa 3".
- [ ] **Passo 5:** `pnpm db:test:prepare && pnpm test` → PASSA.
- [ ] **Passo 6:** e2e (cenário sem profissionais; menu "Equipe"; nova consulta sem profissional/sala; Início com "Venha à recepção da Fisioterapia.").
- [ ] **Passo 7:** docs (README: seed sem profissionais, login; sem limite de lotação; requisitos: agenda sem profissional).
- [ ] **Passo 8:** `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`.
- [ ] **Passo 9:** commit `feat: drop professionals, rooms and the per-slot limit`.

### Tarefa 4: Responsáveis (etapa 4)

**Arquivos:**
- Migration `<ts>_responsaveis`: model `PatientGuardian` (`id`, `patientId` → `Patient` cascade, `name`, `phone`, `createdAt`; `@@unique([patientId, phone])`, `@@index([phone])`); `DELETE FROM "PushSubscription"` e depois `ADD COLUMN "viaPhone" TEXT NOT NULL`.
- Criar: `src/features/pacientes/responsaveis.ts` (regras e "Número que perde o acesso"), `src/features/pacientes/responsaveis.int.test.ts`, `src/features/auth/escolha.ts` + `escolha.test.ts` (rótulos de "Quem é você?"), `src/app/(equipe)/admin/pacientes/[id]/responsaveis/[guardianId]/encerrar/page.tsx` (confirmação própria).
- Modificar: `src/features/auth/{otp,sessao,actions}.ts`, `src/app/(paciente)/entrar/quem/page.tsx`, `src/app/(paciente)/inicio/page.tsx`, `src/features/lembretes/{inscricao,textos,job}.ts`, `src/features/lembretes/canais/{tipos,console}.ts`, `src/app/api/push/inscricao/route.ts`, `src/app/(paciente)/inicio/` (componente cliente `ReenviarInscricao`, reaproveitando a lógica de `AtivarLembretes.verificar` sem pedir permissão), `src/features/pacientes/{cadastro,actions,lgpd}.ts`, `src/app/(equipe)/admin/pacientes/{page,[id]/page,[id]/privacidade/[acao]/page}.tsx`, `src/app/(paciente)/privacidade/page.tsx`, `docs/requisitos.md` (RNF01), README.
- Testes: `cadastro.int.test.ts`, `otp.int.test.ts`, `sessao.int.test.ts`, `lgpd.int.test.ts`, `webpush.int.test.ts`, `src/app/api/push/inscricao/route.int.test.ts`, `textos.test.ts`, `job.int.test.ts`, e2e `entrada.spec.ts` (responsável).

**Interfaces:**
- `PacienteDoNumero = { id: string; firstName: string; fullName: string; acompanha: boolean }`. `pacientesDoTelefone(phone, opcoes?: { tx?: Tx; exceto?: string })`: ativos, não anonimizados, `OR: [{ phone }, { guardians: { some: { phone } } }]`, `take: 50`, ordem por nome; `acompanha = paciente.phone !== phone`.
- `switchPatient` e `escolherPaciente` passam a validar pelo resultado de `pacientesDoTelefone(session.verifiedPhone)`.
- `rotulosDaEscolha(pacientes: PacienteDoNumero[]): { id: string; rotulo: string }[]` — primeiro nome, ou nome completo quando o primeiro nome se repete na lista; sufixo " — você acompanha" quando `acompanha`. Título: "De quem você quer ver as consultas?" se algum `acompanha`, senão "Quem é você?".
- `retirarAcessoDoNumero(tx: Tx, patientId: string, phone: string, agora?: Date): Promise<{ sessoes: number }>`:
  1. `outros = pacientesDoTelefone(phone, { tx, exceto: patientId })`;
  2. `outros[0]` existe → `session.updateMany({ where: { patientId, verifiedPhone: phone }, data: { patientId: outros[0].id } })`; senão `deleteMany` dessas sessões e `invalidateClinicCodes(tx, phone, agora)`.
  - Chamar **antes** de mudar o vínculo no banco não funciona para o passo 1 (o número ainda alcança A): por isso o parâmetro `exceto`.
- Regras (`responsaveis.ts`): `MAX_RESPONSAVEIS = 3`; `ErroDeResponsavel = "proibido" | "nao_encontrado" | "limite" | "mesmo_numero_do_paciente" | "ja_cadastrado" | "sem_contato"`. Mensagens: "Este número já é o do paciente.", "Cada paciente pode ter até 3 responsáveis.", "Este responsável já está cadastrado.", "O paciente precisa ter celular próprio ou pelo menos um responsável.".
  - `adicionarResponsavel(actor, patientId, { name, phone }): Result<{ guardianId; codigo: CodigoEmitido }, ErroDeResponsavel>` — emite código do número (auditoria `paciente.responsavel.adicionar`, sem telefone).
  - `removerResponsavel(actor, patientId, guardianId)` — recusa `sem_contato` se o paciente ficaria sem celular e sem responsável; `retirarAcessoDoNumero` + `pushSubscription.deleteMany({ patientId, viaPhone })` + delete; auditoria `paciente.responsavel.remover`.
  - `atualizarResponsavel(actor, patientId, guardianId, { name, phone })` — trocar o número = retirar o antigo + apagar inscrições do antigo + emitir código para o novo.
  - `encerrarSessoesDoResponsavel(actor, patientId, guardianId)` — `session.deleteMany({ verifiedPhone })` e `pushSubscription.deleteMany({ viaPhone })` em todos os pacientes; auditoria `paciente.responsavel.encerrar_sessoes` com contagens.
- `cadastro.ts`: `DadosDoPaciente = { name: string; phone: string | null; responsaveis: { name: string; phone: string }[] }` (só no cadastro; edição de responsáveis é por item). `criarPaciente` devolve `codigos: { para: string /* nome */; telefoneMascarado: string; codigo: CodigoEmitido }[]` (um por número). `atualizarPaciente` com celular trocado: `retirarAcessoDoNumero` do antigo + `pushSubscription.deleteMany({ patientId, viaPhone: antigo })`; não apaga por `patientId`. `gerarCodigoDeAcesso(actor, patientId, para: "paciente" | { guardianId: string })`. `clinicCodeStatus` aparece por número na ficha.
- `lgpd.ts`: `encerrarSessoes` apaga sessões `verifiedPhone = celular próprio` e inscrições `{ patientId, viaPhone: celular próprio }`; paciente sem celular → `nao_encontrado` (e o botão não aparece). `anonimizarPaciente` e `excluirPaciente`: `retirarAcessoDoNumero` para o celular próprio e cada responsável **antes**; anonimizar faz `patientGuardian.deleteMany` e `pushSubscription.deleteMany({ patientId })`. `removerAcessos` deixa de existir. Exportação inclui `responsaveis: { nome; telefone }[]`.
- Push: `salvarInscricao(verifiedPhone: string, inscricao)` faz upsert para cada `pacientesDoTelefone(verifiedPhone)` com `viaPhone`. A rota passa `session.verifiedPhone`. `ReenviarInscricao` (cliente, no Início): se `Notification.permission === "granted"` e há `getSubscription()`, faz o POST em silêncio; erros vão para `console.error`, sem UI.
- Textos: `DadosDoTexto` ganha `terceiraPessoa: boolean`; `montarTexto` escolhe `CORPO` ou `CORPO_TERCEIRA_PESSOA` (tabela acima) e omite a saudação na terceira pessoa. O job calcula `terceiraPessoa` pelo `_count` de `patient.guardians` (incluir em `COM_DADOS`).
- Job: `motivoParaIgnorar` → "paciente removido" só se inativo, anonimizado ou sem nome. `Recipient = { patientId: string; phone: string | null }`. `ConsoleChannel` mostra `recipient.phone ? maskPhoneForLog(recipient.phone) : "sem celular próprio"`; retorno igual.
- Início: `session.verifiedPhone !== paciente.phone` → título "Consultas de {primeiro nome}" no lugar de "Olá, …". "Trocar de pessoa" aparece quando `pacientesDoTelefone` tem mais de um.
- Recepção: bloco "Responsáveis (opcional)" no cadastro (até 3 linhas fixas de nome + `CampoTelefone`, vazias ignoradas — funciona sem JS) com o aviso "Cadastre o responsável só com a autorização do paciente ou do responsável legal."; celular do paciente opcional quando há responsável. Na ficha, lista de responsáveis com editar, remover, "Gerar novo código" e "Encerrar sessões deste responsável", e formulário "Adicionar responsável".
- `/privacidade` e RNF01: "do paciente: nome e celular; do responsável (opcional): nome e celular".

- [x] **Passo 0:** dono do projeto aprovou os textos acima em 2026-11-27, sem ajustes (primeiro nome na terceira pessoa).
- [ ] **Passo 1: testes que falham:**
  - `responsaveis.int.test.ts`: limite de 3; `mesmo_numero_do_paciente`; `sem_contato` ao remover o último contato; `responsável de A e B, vendo A, removido de A: sessão passa para B e o código pendente continua`; `removido do único paciente: sessão apagada e código invalidado`; `removido de A deixa de receber push de A` (inscrição `{A, viaPhone}` some, `{B, viaPhone}` fica); `encerrar sessões do responsável derruba todas as sessões e inscrições do número`.
  - `otp.int.test.ts`: `verifyOtp` pelo número do responsável devolve o paciente com `acompanha: true`; `take` de 50 (55 pacientes → 50).
  - `sessao.int.test.ts`: `switchPatient` aceita acompanhado e recusa estranho.
  - `cadastro.int.test.ts`: código para cada número ao cadastrar; troca do celular próprio — número antigo perde sessões, códigos e inscrições; cônjuge que divide o antigo continua com a sessão (reapontada).
  - `lgpd.int.test.ts`: `encerrarSessoes` só derruba o celular próprio; anonimizar/excluir não derrubam o responsável em outros pacientes; anonimizar apaga todas as inscrições.
  - `route.int.test.ts`: inscrição pelo responsável grava uma linha por paciente alcançado, com `viaPhone`.
  - `textos.test.ts`: tabela das duas versões (sete tipos), sem link, com `FINAL_CONTRA_GOLPES`.
  - `escolha.test.ts`: nomes repetidos → completos; sufixo "— você acompanha".
  - `job.int.test.ts`: paciente sem celular próprio com responsável **não** é ignorado.
- [ ] **Passo 2:** `pnpm test` → FALHA.
- [ ] **Passo 3:** migration, schema, `responsaveis.ts`, ajustes em auth, lembretes, LGPD, telas.
- [ ] **Passo 4:** `pnpm db:test:prepare && pnpm test` → PASSA.
- [ ] **Passo 5:** e2e: cadastrar paciente com responsável, entrar pelo número do responsável, ver "De quem você quer ver as consultas?" / "Consultas de …"; axe nas telas do paciente.
- [ ] **Passo 6:** docs (README: responsáveis e a limitação do push até o responsável abrir o app; requisitos RF01/RNF01; `/privacidade`).
- [ ] **Passo 7:** `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`.
- [ ] **Passo 8:** commit `feat: let guardians follow a patient's appointments`.

### Tarefa 5: Quem ativou os lembretes (etapa 5)

**Arquivos:** `src/features/pacientes/cadastro.ts`, `src/app/(equipe)/admin/pacientes/{page,[id]/page}.tsx`, `src/features/pacientes/cadastro.int.test.ts`, `e2e/admin.spec.ts`, README.

**Interfaces:**
- `FiltroDePacientes = { pagina: number; busca?: string; soSemLembretes?: boolean }` (`soSemLembretes` → `pushSubscriptions: { none: {} }`); cada item ganha `lembretesAtivadosEm: Date | null` (`max(createdAt)` das inscrições, via `pushSubscriptions: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt } }`).
- `lembretesDoPaciente(patientId): Promise<Date | null>` para a ficha.
- Texto: "Lembretes no celular: Ativado em 12/11" (`formatDiaEMes`) / "Não ativado". Filtro (checkbox GET `semLembretes=1`): "Só quem não ativou". Ajuda: "Ativado quer dizer que o paciente ou um responsável ligou os lembretes. Se desligar as notificações ou desinstalar o app, o registro continua até um envio falhar. No iPhone só funciona com o app na tela inicial."

- [ ] **Passo 1: teste que falha:** `marca ativado pela inscrição mais recente, inclusive a que veio do responsável` e `filtra só quem não ativou`.
- [ ] **Passo 2:** `pnpm test src/features/pacientes` → FALHA.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** `pnpm test` → PASSA.
- [ ] **Passo 5:** e2e do filtro; README corrige "aparece em destaque" (só depois de um lembrete tentado; para saber antes, usar este filtro).
- [ ] **Passo 6:** `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`.
- [ ] **Passo 7:** commit `feat: show which patients turned on phone reminders`.

### Tarefa 6: Suspender atendimento e tela de avisos (etapa 6)

**Arquivos:**
- Migration `<ts>_suspensao_de_atendimento`: model `ServiceSuspension` (`id`, `startsAt`, `endsAt` timestamptz, `createdById` → `User`, `createdAt`, `reopenedAt?`, `reopenedById?` → `User`); `Appointment.suspensionId?` (`onDelete: SetNull`, índice); `Reminder.suspensionId?` (`onDelete: SetNull`), `seenAt?`, `calledAt?`, `calledById?` (→ `User`, `SetNull`); `ReminderKind` + `ATENDIMENTO_SUSPENSO`.
- Criar: `src/features/suspensao/{suspender.ts,avisos.ts,actions.ts,suspender.int.test.ts,avisos.int.test.ts}`, `src/app/(equipe)/admin/agenda/suspender/{page.tsx,confirmar/page.tsx}`, `src/app/(equipe)/admin/agenda/suspensoes/{page.tsx,[id]/page.tsx,[id]/reabrir/page.tsx}`, `src/app/(paciente)/inicio/RecadoDeSuspensao.tsx` (cliente que chama a action de "ciente" ao montar).
- Modificar: `src/features/agenda/{consultas,actions}.ts`, `src/features/lembretes/{job,textos,consulta,fila}.ts`, `src/app/(equipe)/admin/agenda/page.tsx` (botão), `src/components/NavEquipe.tsx` (menu "Atendimento suspenso"), `src/app/(paciente)/inicio/page.tsx`, `e2e/cenario.ts` (modo `--suspensao`), `e2e/admin.spec.ts` ou novo `e2e/suspensao.spec.ts`, `src/test/db.ts` (`ServiceSuspension` em `TABELAS`), README, `docs/requisitos.md`.

**Interfaces:**
- `suspender.ts`:
  - `Intervalo` de `recorrencia.ts`. `consultasAtingidas(tx: Tx, intervalo: Intervalo, agora: Date)` — `status in STATUS_ATIVOS`, `startsAt > agora`, `startsAt < fim`, `endsAt > início`; inclui `patient { id, name }`; `take: 1000`.
  - `previaDaSuspensao(intervalo, agora): Promise<{ consultas; pacientes: number; semLembretes: number }>`.
  - `ErroDeSuspensao = "proibido" | "intervalo_invalido"`; `validarIntervalo(dia: string, das: string, as: string, agora: Date): Result<Intervalo, "intervalo_invalido">` (fim > início, mesmo dia, fim > agora). "Dia todo" = `00:00`–`23:59`. `ATALHOS_DE_HORARIO: readonly { rotulo: string; das: string; as: string }[] = [{ rotulo: "Dia todo", das: "00:00", as: "23:59" }]` (preparado para atalhos configuráveis).
  - `suspenderAtendimento(actor: Ator, intervalo: Intervalo, agora?: Date): Promise<Result<{ suspensionId: string; canceladas: number; pacientes: number }, ErroDeSuspensao>>` — transação com `travarAgenda`; reaproveita suspensão ativa de mesmo `startsAt`/`endsAt`; recalcula `consultasAtingidas`; `updateMany` status `CANCELADA` + `suspensionId`; um `Reminder` por paciente (`dedupeKey = "suspensao:{id}:{patientId}"`, `scheduledFor = agora`, `suspensionId`, sem `appointmentId`); auditoria `atendimento.suspender` com `{ startsAt, endsAt, canceladas, pacientes }`. Não enfileira `CANCELADA`.
  - `reabrirAtendimento(actor, suspensionId, agora?)` — sob `travarAgenda`, `reopenedAt`/`reopenedById`, auditoria `atendimento.reabrir`. Não restaura nem avisa.
  - `suspensoesQueEncostam(tx, intervalos: Intervalo[]): Promise<Date[]>` (inícios dos intervalos que encostam em suspensão ativa) — usado por `criarConsulta`, `remarcarConsulta` e `criarSerie` (dentro da transação, depois de `travarAgenda`), devolvendo `err({ tipo: "suspenso", datas })`. Mensagens: consulta/remarcação "Neste horário a clínica não terá atendimento."; série "A série não foi criada: nestas datas a clínica não terá atendimento: {datas}. Crie a série depois desse dia ou reabra o atendimento.".
- `avisos.ts`:
  - `SituacaoDoAviso = "precisa_ligar" | "enviando" | "enviado" | "ciente" | "avisado_por_telefone" | "nao_enviado"`.
  - `situacaoDoAviso(aviso: { status: ReminderStatus; seenAt: Date | null; calledAt: Date | null }): SituacaoDoAviso` — função pura, precedência `seenAt` > `calledAt` > status (`SEM_DESTINO`/`FALHOU` → precisa ligar; `PENDENTE`/`ENVIANDO` → enviando; `ENVIADO` → enviado; `IGNORADO` → não enviado).
  - `avisosDaSuspensao(suspensionId)`: suspensão + por paciente: nome, consultas canceladas com aquele `suspensionId` (horários), telefones (responsáveis primeiro, com nome; depois o do paciente), situação, motivo (`error`) quando `IGNORADO`. Ordem das listas: precisa ligar, enviando, enviado, ciente, avisado por telefone, não enviado.
  - `registrarLigacao(actor, reminderId)` — `calledAt`, `calledById`, auditoria `atendimento.ja_liguei` sem telefone.
  - `marcarCiente(patientId, agora?)` — `reminder.updateMany({ where: { patientId, kind: "ATENDIMENTO_SUSPENSO", seenAt: null, suspension: { … consultas ainda não passadas } }, data: { seenAt: agora } })`.
  - `recadosDeSuspensao(patientId, agora)` — consultas do paciente com `suspensionId` não nulo e `startsAt > agora`.
- Job: `if (aviso.kind === "ATENDIMENTO_SUSPENSO" || DE_SERIE.includes(aviso.kind)) return null;` logo após a checagem de paciente removido. `COM_DADOS` inclui `suspension` e as consultas do paciente com aquele `suspensionId` (contagem) para o texto. `DadosDoTexto` ganha `suspensao?: { startsAt: Date; endsAt: Date; diaTodo: boolean; consultas: number }`.
- `ROTULO_DO_TIPO.ATENDIMENTO_SUSPENSO = "Atendimento suspenso"`.
- Telas:
  - Agenda: botão "Suspender atendimento" → `/admin/agenda/suspender?dia=AAAA-MM-DD`.
  - Formulário: Dia, Das, Às, botão "Dia todo" (preenche via link `?dia=…&das=00:00&as=23:59`, sem JS). "Ver o que será cancelado" → `/admin/agenda/suspender/confirmar?dia&das&as` (GET).
  - Confirmação: lista (nome + horário), "X consultas, Y pacientes", "Z pacientes sem lembretes ativados"; "Confirmar e avisar os pacientes" (Server Action → `after(enviarAvisosAgora)` → redirect `/admin/agenda/suspensoes/{id}`) e "Voltar".
  - Avisos `/admin/agenda/suspensoes/[id]`: cabeçalho com intervalo e contagens, "Atualizar" (link para a mesma página), "Reabrir" (→ `/reabrir`, confirmação própria). Listas acima; "Ligar" (`tel:`) e "Já liguei" em "Precisa ligar" e "Enviado, ainda não visto". Ajuda: "“Enviado” quer dizer que o serviço de notificação do celular aceitou o aviso, não que ele apareceu. Celular desligado ou sem internet por mais de 24 horas perde o aviso, e nenhuma notificação confirma a leitura. “Ciente” só aparece quando o paciente abre o aplicativo." Padrão `tabela-empilhada`.
  - Lista `/admin/agenda/suspensoes`: futuras e passadas, "Ver avisos", "Reabrir" (só ativas).
  - Início do paciente: recado em destaque (textos na seção de textos) + `BotaoLigar`; `RecadoDeSuspensao` chama `marcarCienteAction` em `useEffect` (Server Action, nada de escrita no render). Cancelamentos comuns: fora (o spec diz "se for simples"; não é, porque não guardam `seenAt` por consulta hoje).

- [ ] **Passo 1: testes que falham** (`suspender.int.test.ts`, `avisos.int.test.ts`, `job.int.test.ts`, `textos.test.ts`):
  - `cancela só o que encosta e só o que ainda não começou` (consulta 9h com `agora` 10h fica AGENDADA);
  - `um aviso por paciente com duas consultas, e suspensionId nas duas`;
  - `aviso ATENDIMENTO_SUSPENSO sem appointmentId é enviado` (job com `ConsoleChannel("test")` → `ENVIADO`);
  - `duas confirmações simultâneas criam uma suspensão e um aviso por paciente`;
  - `consulta marcada depois da prévia também é cancelada`;
  - `consulta marcada ao mesmo tempo não nasce no intervalo` (`Promise.all([suspender, criarConsulta])` → nunca existe consulta ativa no intervalo);
  - `criarConsulta e remarcarConsulta recusam horário suspenso`; `criarSerie recusa a série inteira e informa as datas`;
  - `reabrir não restaura e libera novas marcações`;
  - `situacaoDoAviso` — tabela com as seis situações e a precedência (seenAt com FALHOU → ciente; calledAt com ENVIADO → avisado por telefone);
  - `Já liguei grava calledAt e audita sem telefone`;
  - `webpush sem chave → FALHOU`, `webpush sem inscrição → SEM_DESTINO` para o aviso de suspensão;
  - textos de suspensão: dia todo / com horário, uma / várias consultas, terceira pessoa.
- [ ] **Passo 2:** `pnpm test` → FALHA.
- [ ] **Passo 3:** migration, schema, módulos, job, textos, telas, menu.
- [ ] **Passo 4:** `pnpm db:test:prepare && pnpm test` → PASSA.
- [ ] **Passo 5: e2e (padrão provisório 15.A):**
  - `admin suspende pela tela, paciente vê o recado e o admin vê "Ciente"`;
  - `tela de avisos mostra cada situação`: `e2e/cenario.ts --suspensao` cria a suspensão, consultas canceladas com `suspensionId` e `Reminder` fixos (`SEM_DESTINO`, `FALHOU`, `ENVIADO`, `ENVIADO`+`seenAt`, `IGNORADO`), depois abre a tela; confere listas e "Já liguei".
- [ ] **Passo 6:** docs (README: suspensão; requisitos: agenda).
- [ ] **Passo 7:** `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e`.
- [ ] **Passo 8:** commit `feat: suspend service for a time range and track who was told`.

### Tarefa 7: Documentação final (etapa 7)

**Arquivos:** `README.md`, `docs/requisitos.md`, `.env.example`, `.env.test`, `deploy/oracle/.env.example`, `deploy/oracle/README.md`.

- [ ] **Passo 1:** `git grep -n -i "sms\|whatsapp\|profissional\|sala\|lotação\|90 dias"` em README, docs e `deploy/`; cada ocorrência corrigida ou justificada (WhatsApp de contato opcional continua).
- [ ] **Passo 2:** conferir itens da seção 10 do spec, um a um (descrição do produto, entrada e roteiro, variáveis, canais, "Rodar no computador", publicação, "Decisões que vale conhecer", correção de "quem aparece em destaque"; RF01, RF02, agenda, RNF01, RNF02, "O que ainda falta").
- [ ] **Passo 3:** `pnpm lint && pnpm typecheck && pnpm test`.
- [ ] **Passo 4:** commit `docs: update docs after the clinic meeting changes`.

---

## Conferência da migration da etapa 3

_(preencher no Passo 4 da Tarefa 3)_

Feita em 2026-11-27, num banco separado (`simplefisio_migcheck`, apagado depois):

1. `prisma migrate deploy` até `20261127130000_sessao_180_dias` e o seed antigo com `SEED_DEMO=true` (8 pacientes, 3 profissionais, 56 consultas).
2. Inseridas à mão: uma consulta `AGENDADA` do mesmo paciente, com outro profissional, 10 minutos depois da primeira consulta ativa (sobreposição) e uma consulta criada por um profissional. Total: 58 consultas, 50 ativas; usuários: 3 `PROFISSIONAL`, 1 `ADMIN`.
3. `prisma migrate deploy` com `20261127140000_sem_profissionais_e_salas`: aplicou sem erro. Resultado: 56 consultas (48 ativas), as duas inseridas foram apagadas; só 1 usuário `ADMIN`; `enum_range(Role) = {ADMIN}`; restrições `appointment_range_valid` e `appointment_patient_no_overlap`.
