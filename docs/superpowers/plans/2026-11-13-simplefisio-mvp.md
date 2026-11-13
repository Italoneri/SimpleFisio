# SimpleFisio MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** PWA de agendamento e lembretes para pacientes idosos da clínica-escola de Fisioterapia, com três perfis, lembretes idempotentes e mínimo de dados.

**Architecture:** Next.js App Router com Server Actions validadas por Zod. Regras de negócio em funções puras por feature (`src/features/*`); banco e envio de mensagens nas bordas. Sessão própria em tabela Postgres; conflito de horário garantido por restrição de exclusão no banco; lembretes como fila/outbox com chave de deduplicação única.

**Tech Stack:** Next.js 16, React 19, TypeScript, Prisma 7 + PostgreSQL 17, Tailwind CSS 4, Zod 4, `@node-rs/argon2`, `web-push`, Vitest, Playwright + `@axe-core/playwright`, pnpm, docker-compose.

**Spec:** `docs/superpowers/specs/2026-11-13-simplefisio-design.md`

## Global Constraints

- Do paciente só existem `name` e `phone`. Nenhum outro campo pessoal.
- Fuso fixo `America/Sao_Paulo`; banco em UTC (`timestamptz`); toda a interface em pt-BR.
- Toda página, action e rota começa com `requireSession([...])`. Consulta de paciente sempre filtra pelo `patientId` da sessão.
- Nunca logar telefone completo, código OTP ou token. Usar `maskPhoneForLog` → `(62) 9****-1234`.
- Mensagens ao paciente: sem link, só primeiro nome, dia, horário e nome da clínica; terminam com "A clínica nunca pede dinheiro, Pix ou senhas."
- Área do paciente: fonte base 20 px, botões ≥ 56 px de altura e sempre com texto, uma ação principal por tela, navegação de 4 itens, sem pop-up, sem gesto, sem limite de tempo além do OTP.
- OTP: 6 dígitos, 10 min, 5 tentativas; 3 códigos por telefone a cada 15 min; 10 por IP por hora.
- Sessão: paciente 90 dias (configurável), equipe 8 h. Cookie `httpOnly`, `secure` em produção, `sameSite=lax`.
- Segredos só em variáveis de ambiente, validadas em `src/lib/env.ts`.
- Sem `any`, sem `as` para forçar tipo, sem `!`. Exports nomeados (exceto páginas/layouts do Next).
- Testes ao lado do arquivo testado; nomes em 3ª pessoa sem "should". Integração usa Postgres real (`simplefisio_test`).
- Um commit por etapa, formato `tipo: descrição em minúscula`.
- Conferir a documentação atual de Next 16 e Prisma 7 antes de usar APIs que mudaram (`proxy.ts`, `prisma.config.ts`, driver adapter).

## Review Focus

1. **Telefone digitado de formas diferentes** (`62 99999-1234`, `+55 (62) 99999-1234`, `062999991234`): todas viram o mesmo E.164; número sem DDD devolve erro "incompleto". → teste em Task 1.
2. **Código OTP com zero à esquerda ou espaços** (`012345`, `012 345`): aceito como texto, nunca convertido em número. → teste em Task 3.
3. **Consultas encostadas** (14h00–14h50 e 14h50–15h40, mesmo profissional): não é conflito; intervalo é semiaberto `[)`. → teste em Task 6.
4. **Consulta perto da meia-noite em São Paulo** (23h30 local = dia seguinte em UTC): aparece no dia certo na agenda, e "amanhã"/"hoje" no lembrete é calculado no fuso local. → testes em Task 1 e Task 10.
5. **Paciente anonimizado ou inativo com sessão viva ou lembrete pendente**: sessão é recusada e lembrete vira `IGNORADO`, sem erro. → testes em Task 4 e Task 10.

---

## Estrutura de arquivos

```
prisma/schema.prisma · prisma/migrations/* · prisma/seed.ts · prisma.config.ts
src/lib/        env.ts · db.ts · logger.ts · telefone.ts · datas.ts · result.ts
src/features/auth/         limites.ts · otp.ts · sessao.ts · senha.ts · loginEquipe.ts
                           sms/SmsProvider.ts · sms/console.ts · sms/http.ts · sms/index.ts
                           actions.ts
src/features/agenda/       conflito.ts · recorrencia.ts · status.ts · consultas.ts · actions.ts
src/features/pacientes/    cadastro.ts · lgpd.ts · actions.ts
src/features/equipe/       cadastro.ts · actions.ts
src/features/lembretes/    textos.ts · fila.ts · job.ts · canais/{tipos,console,webpush,sms,whatsapp,index}.ts
src/features/auditoria/    registrar.ts
src/features/configuracoes/ clinica.ts · actions.ts
src/components/            Botao.tsx · Cartao.tsx · NavPaciente.tsx · CampoTelefone.tsx
                           AvisoSeguranca.tsx · AumentarLetra.tsx · NavEquipe.tsx
src/app/(paciente)/…  src/app/(equipe)/…  src/app/api/cron/lembretes/route.ts
src/app/api/push/inscricao/route.ts · src/app/manifest.ts · src/proxy.ts
public/sw.js · public/icons/*
e2e/*.spec.ts
```

---

## Etapa 1 — Base e banco

### Task 1: Projeto, utilitários e ambiente

**Files:** `package.json`, `docker-compose.yml`, `docker/init-test-db.sql`, `.env.example`, `vitest.config.ts`, `src/lib/{env,logger,telefone,datas,result}.ts` + testes.

**Produces:**
- `type Result<T, E> = { ok: true; value: T } | { ok: false; error: E }`; `ok(value)`, `err(error)`.
- `parsePhoneBR(input: string): Result<string, "incompleto" | "invalido">` — devolve E.164 `+5562999991234`.
- `maskPhoneForLog(e164: string): string` → `(62) 9****-1234`; `formatPhoneDisplay(e164): string` → `(62) 99999-1234`.
- `TZ = "America/Sao_Paulo"`; `formatDataPorExtenso(d: Date): string` → `Quinta-feira, 20 de novembro, às 14h` (`às 14h30` se houver minutos); `formatHora(d)` → `14h`; `diaLocal(d): string` → `2026-11-20`; `deLocalParaUtc(dia: string, hora: string): Date`; `diaRelativo(alvo: Date, agora: Date): "hoje" | "amanhã" | null`; `primeiroNome(nome: string): string`.
- `env` (Zod): `DATABASE_URL`, `SESSION_SECRET` (≥32), `OTP_PEPPER` (≥32), `CRON_SECRET`, `SMS_PROVIDER` (`console`|`http`), `NOTIFICATION_CHANNEL` (`console`|`webpush`|`sms`|`whatsapp`), `VAPID_PUBLIC_KEY?`, `VAPID_PRIVATE_KEY?`, `VAPID_SUBJECT?`, `SEED_ADMIN_EMAIL?`, `SEED_ADMIN_PASSWORD?`.
- `logger.info|warn|error(operation: string, fields?: Record<string, string | number | boolean | null>)` — uma linha JSON.

- [ ] Criar projeto Next (App Router, TS, Tailwind, `src/`), pnpm; adicionar Vitest. Postgres 17 no compose, porta do host `5433`, bancos `simplefisio` e `simplefisio_test`.
- [ ] Testes `telefone.test.ts` (tabela): `"62 99999-1234"`, `"+55 (62) 99999-1234"`, `"062999991234"`, `"5562999991234"` → `+5562999991234`; `"99999-1234"` → `incompleto`; `"62 1234"` → `incompleto`; `"abc"` → `invalido`; `maskPhoneForLog("+5562999991234") === "(62) 9****-1234"`.
- [ ] Testes `datas.test.ts`: `formatDataPorExtenso(2026-11-20T17:00Z) === "Sexta-feira, 20 de novembro, às 14h"`; com minutos `às 14h30`; `diaLocal(2026-11-21T02:30Z) === "2026-11-20"` (23h30 local); `deLocalParaUtc("2026-11-20","14:00")` = `17:00Z`; `diaRelativo` devolve `amanhã` para 23h30 local do dia seguinte; `primeiroNome("Maria das Dores") === "Maria"`.
- [ ] Implementar; `pnpm test` verde.

### Task 2: Schema, migrations e seed

**Files:** `prisma/schema.prisma`, `prisma.config.ts`, migration inicial, migration SQL `exclusao_conflitos`, `prisma/seed.ts`, `src/lib/db.ts`, `src/test/db.ts`, `src/features/agenda/conflito.int.test.ts`.

**Produces:** `db` (PrismaClient); modelos e enums da seção 6 do spec, com nomes exatos: `User`, `Patient`, `Room`, `AppointmentSeries`, `Appointment`, `OtpChallenge`, `Session`, `PushSubscription`, `Reminder`, `ClinicSettings`, `AuditLog`, `RateLimitEvent`; enums `Role {ADMIN PROFISSIONAL}`, `AppointmentStatus {AGENDADA CONFIRMADA REALIZADA FALTOU CANCELADA}`, `PatientResponse {VAI NAO_VAI}`, `SessionKind {PATIENT STAFF}`, `ReminderKind {LEMBRETE CRIADA REMARCADA CANCELADA SERIE_CRIADA SERIE_CANCELADA}`, `ReminderStatus {PENDENTE ENVIANDO ENVIADO SEM_DESTINO FALHOU IGNORADO}`. `Reminder` tem também `patientId` e `seriesId?`; `appointmentId?` é opcional (mensagens de série). `resetDb()` para testes (TRUNCATE de tudo).

Migration SQL à mão:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE "Appointment" ADD CONSTRAINT appointment_professional_no_overlap
  EXCLUDE USING gist ("professionalId" WITH =, tstzrange("startsAt","endsAt",'[)') WITH &&)
  WHERE (status <> 'CANCELADA');
ALTER TABLE "Appointment" ADD CONSTRAINT appointment_room_no_overlap
  EXCLUDE USING gist ("roomId" WITH =, tstzrange("startsAt","endsAt",'[)') WITH &&)
  WHERE (status <> 'CANCELADA' AND "roomId" IS NOT NULL);
ALTER TABLE "Appointment" ADD CONSTRAINT appointment_range_valid CHECK ("endsAt" > "startsAt");
```

- [ ] Teste de integração: duas consultas sobrepostas do mesmo profissional → segunda falha com código Postgres `23P01`; encostadas (14h00–14h50, 14h50–15h40) passam; sobreposta a uma `CANCELADA` passa; mesma sala com profissionais diferentes falha.
- [ ] Seed: `ClinicSettings`, 1 admin (de `SEED_ADMIN_*`), 3 profissionais, 2 salas, 8 pacientes fictícios (dois no mesmo telefone), consultas passadas (realizada/faltou/cancelada) e futuras, relativas a "hoje". Telefones fictícios na faixa `+55 62 90000-00xx`.
- [ ] **Commit etapa 1:** `chore: scaffold project, database schema and seed`

---

## Etapa 2 — Autenticação

### Task 3: Limites, SMS e OTP

**Files:** `src/features/auth/{limites,otp}.ts`, `sms/*`, testes de integração.

**Produces:**
- `consumeRateLimit(key: string, rule: { max: number; windowMs: number }): Promise<boolean>` (chave guardada como SHA-256).
- `interface SmsProvider { send(toE164: string, text: string): Promise<void> }`; `getSmsProvider(): SmsProvider`. `ConsoleSmsProvider` lança erro se `NODE_ENV === "production"`.
- `requestOtp(input: { phone: string; ip: string }): Promise<{ status: "sent" } | { status: "rate_limited" }>` — para número sem paciente ativo devolve `sent` sem enviar SMS.
- `verifyOtp(input: { phone: string; code: string }): Promise<{ status: "ok"; patients: { id: string; firstName: string }[] } | { status: "invalid"; attemptsLeft: number } | { status: "expired" } | { status: "locked" }>`.
- `otpSmsText(clinicName, code)` com o texto exato do spec.

- [ ] Testes: código certo → `ok` com os pacientes do número (2 no telefone compartilhado); errado → `invalid` com `attemptsLeft: 4`; 5 erros → `locked` e o código certo deixa de valer; vencido (relógio falso +11 min) → `expired`; código usado não vale de novo; `"012345"` e `"012 345"` aceitos quando o código é `012345`; 4º pedido em 15 min → `rate_limited`; número desconhecido → `sent`, nenhum SMS, nenhum `OtpChallenge` utilizável; `codeHash` no banco ≠ código.
- [ ] Implementar com `crypto.randomInt`, HMAC-SHA256 (`OTP_PEPPER`) e `timingSafeEqual`.

### Task 4: Sessão, senha e autorização

**Files:** `src/features/auth/{sessao,senha,loginEquipe}.ts` + testes.

**Produces:**
- `type SessionData = { kind: "PATIENT"; sessionId: string; patientId: string; verifiedPhone: string } | { kind: "STAFF"; sessionId: string; userId: string; role: "ADMIN" | "PROFISSIONAL" }`.
- `createPatientSession(patientId, verifiedPhone): Promise<{ token: string; expiresAt: Date }>`; `createStaffSession(userId)`; `resolveSession(token: string | undefined): Promise<SessionData | null>` (recusa vencida, paciente inativo/anonimizado, usuário inativo); `destroySession(sessionId)`; `revokePatientSessions(patientId): Promise<number>`; `switchPatient(session, patientId): Promise<Result<void, "forbidden">>` (só paciente ativo do mesmo `verifiedPhone`).
- Borda Next: `getSession(): Promise<SessionData | null>`, `requireSession<K extends "PATIENT" | "ADMIN" | "PROFISSIONAL">(allowed: K[])` (redireciona para `/entrar` ou `/equipe/entrar`), `setSessionCookie`, `clearSessionCookie`. Cookie `sf_session`.
- Cookie de escolha pendente `sf_pendente`: `signPendingPhone(phone): string`, `readPendingPhone(value): string | null` (HMAC com `SESSION_SECRET`, 10 min).
- `hashPassword`, `verifyPassword` (argon2id); `loginStaff({ email, password, ip }): Promise<Result<{ userId: string }, "invalid" | "rate_limited">>` (5 tentativas por e-mail e 20 por IP a cada 15 min; mesma resposta para e-mail ou senha errados; ponto de extensão `secondFactorRequired(user)` que hoje devolve `false`).

- [ ] Testes: token no banco é hash; sessão vencida → `null`; paciente anonimizado com sessão viva → `null`; `revokePatientSessions` derruba todas; `switchPatient` para paciente de outro telefone → `forbidden`; `loginStaff` com senha errada e com e-mail inexistente devolve o mesmo erro; usuário inativo não entra; 6ª tentativa → `rate_limited`.

### Task 5: Telas de entrada e cabeçalhos de segurança

**Files:** `src/proxy.ts`, `src/app/layout.tsx`, `src/app/globals.css`, componentes base, `src/app/(paciente)/entrar/{page,codigo/page,quem/page}.tsx`, `src/app/(equipe)/equipe/entrar/page.tsx`, `src/features/auth/actions.ts`, `src/app/page.tsx` (redireciona conforme sessão).

- [ ] `proxy.ts`: CSP com nonce (`default-src 'self'`, `frame-ancestors 'none'`, `form-action 'self'`), HSTS em produção, `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, `Permissions-Policy`.
- [ ] Actions: `pedirCodigo`, `conferirCodigo`, `escolherPaciente`, `trocarDePessoa`, `sair`, `entrarEquipe`. Mensagens: telefone incompleto → "O número parece incompleto. Confira se colocou o DDD."; pedido aceito → "Se este número estiver cadastrado, o código chega em instantes."; código errado → "O código não confere. Olhe a mensagem de novo e digite os 6 números."; vencido → "Este código venceu. Toque em Enviar novo código."
- [ ] Componentes: `Botao` (≥56 px, variantes `primario`/`secundario`/`perigo`), `CampoTelefone` (máscara, `inputMode="numeric"`, `autoComplete="tel-national"`), `AvisoSeguranca`, `AumentarLetra` (3 tamanhos em `localStorage`, aplica `data-letra` em `<html>`).
- [ ] **Commit etapa 2:** `feat: add otp login, staff login and server-side authorization`

---

## Etapa 3 — Agenda do admin

### Task 6: Domínio da agenda

**Files:** `src/features/agenda/{conflito,recorrencia,status,consultas}.ts` + testes; `src/features/auditoria/registrar.ts`.

**Produces:**
- `expandirRecorrencia(input: { primeiroDia: string; diasDaSemana: number[]; hora: string; semanas: number; duracaoMin: number }): { startsAt: Date; endsAt: Date }[]` (pura).
- `podeTransicionar(de: AppointmentStatus, para: AppointmentStatus, ctx: { role: "ADMIN" | "PROFISSIONAL"; agora: Date; startsAt: Date }): boolean` (pura).
- `type Conflito = { tipo: "profissional" | "sala"; startsAt: Date }`.
- `criarConsulta(actor, input): Promise<Result<Appointment, { conflitos: Conflito[] }>>`; `criarSerie(actor, input): Promise<Result<{ seriesId: string; total: number }, { conflitos: Conflito[] }>>` (tudo ou nada); `remarcarConsulta(actor, id, novoInicio)`; `cancelarConsulta(actor, id, escopo: "esta" | "esta_e_proximas")`; `marcarStatus(actor, id, status)`; `responderPresenca(patientId, appointmentId, resposta: PatientResponse): Promise<Result<void, "nao_e_a_proxima" | "ja_comecou">>`; `proximaConsulta(patientId, agora)`; `consultasFuturas(patientId, agora)`; `historico(patientId, agora)`; `agendaDoDia(filtro)` / `agendaDaSemana(filtro)`.
- `registrarAuditoria(tx, { actorUserId, action, entityType, entityId, details })`.
- Cada mutação grava auditoria e a linha `Reminder` `PENDENTE` na mesma transação (via `enfileirarEvento` da Task 10; até lá, uma função local com a mesma assinatura que só insere a linha).

- [ ] Testes puros: recorrência "terça e quinta, 14h, 8 semanas" gera 16 datas corretas no fuso local; transições válidas/ inválidas em tabela (profissional não cancela; ninguém marca `REALIZADA` antes do início).
- [ ] Testes de integração: conflito de profissional e de sala devolve `conflitos`; encostadas passam; **duas criações simultâneas** (`Promise.all`) → exatamente uma passa; série com uma data em conflito não cria nenhuma; remarcar volta para `AGENDADA` e limpa `patientResponse`; `responderPresenca` `VAI` → `CONFIRMADA`, depois `NAO_VAI` → `AGENDADA`; resposta em consulta que não é a próxima → erro; cancelar "esta e próximas" cancela só as futuras da série.

### Task 7: Cadastros (pacientes, equipe, salas, configurações)

**Files:** `src/features/{pacientes,equipe,configuracoes}/*`, páginas `/admin/{pacientes,profissionais,salas,configuracoes}`, layout `(equipe)` com `NavEquipe`.

- [ ] Actions com Zod e lista explícita de campos; todas com `requireSession(["ADMIN"])` e auditoria. Paciente: `name` (2–80), `phone` via `parsePhoneBR`. Listas paginadas (20 por página). Telefone aparece formatado na tela, mascarado em log e auditoria.
- [ ] Teste de integração: action de cadastro chamada com sessão `PROFISSIONAL` e `PATIENT` é recusada.

### Task 8: Telas de agenda (admin e profissional)

**Files:** `/admin/agenda`, `/admin/agenda/nova`, `/admin/agenda/[id]`, `/profissional/agenda`.

- [ ] Agenda por dia e por semana (parâmetros `?dia=YYYY-MM-DD&visao=dia|semana&profissional=`), tabela acessível, destaque para `NAO_VAI`. Formulário de criação com recorrência opcional; lista de conflitos na própria tela. Remarcar e cancelar com tela de confirmação. Profissional vê só a própria agenda e marca `REALIZADA`/`FALTOU`.
- [ ] **Commit etapa 3:** `feat: add admin scheduling with conflict blocking and recurrence`

---

## Etapa 4 — Área do paciente

### Task 9: Telas do paciente

**Files:** `src/app/(paciente)/{layout,inicio,consultas,historico,falar,e-a-clinica,privacidade}/…`, `NavPaciente.tsx`, `inicio/nao-vou/page.tsx`.

- [ ] `/inicio`: cartão com `formatDataPorExtenso` + `com {displayName}`; "Vou comparecer" (principal) e "Não vou poder ir" (leva a tela de confirmação, depois mostra "Avisamos a clínica. Para marcar outro dia, ligue:"). Sem consulta: "Você não tem consulta marcada. Para marcar, ligue para a clínica." "Trocar de pessoa" só se o telefone tiver mais de um paciente; "Sair" com confirmação.
- [ ] `/historico`: data, horário, profissional, status em texto ("Realizada", "Faltou", "Cancelada").
- [ ] `/falar`: `tel:` e `https://wa.me/55…?text=` com `whatsappGreeting` codificado. `/e-a-clinica`: números oficiais em destaque e lista "A clínica nunca…". `/privacidade` pública.
- [ ] Teste de integração: `historico(patientId)` nunca devolve consulta de outro paciente; `responderPresenca` com consulta de outro paciente é recusada.
- [ ] **Commit etapa 4:** `feat: add patient area with next appointment and history`

---

## Etapa 5 — Lembretes

### Task 10: Canais, fila e job

**Files:** `src/features/lembretes/{textos,fila,job}.ts`, `canais/*` + testes.

**Produces:**
- `type ReminderMessage = { title: string; body: string }`; `type Recipient = { patientId: string; phone: string }`; `NotificationChannel` e `SendResult` como no spec; `getChannel(): NotificationChannel`.
- `montarTexto(kind, dados: { primeiroNome; clinicName; startsAt?; resumoSerie?; agora }): ReminderMessage` (pura).
- `chaveLembrete(appointmentId, offsetMin, startsAt)`, `chaveEvento(appointmentId, kind, startsAt)`, `chaveSerie(seriesId, kind, quando)`.
- `enfileirarEvento(tx, { kind, appointmentId?, seriesId?, patientId, dedupeKey })`.
- `processarPendentes(agora: Date, canal?: NotificationChannel): Promise<{ enviados: number; semDestino: number; falhas: number; ignorados: number }>`.
- `executarJob(agora: Date, canal?): Promise<…>` — cria lembretes da janela, processa, recupera `ENVIANDO` parados, limpa `OtpChallenge` > 24 h, `RateLimitEvent` > 24 h e sessões vencidas.

- [ ] Testes de `textos`: nenhum texto contém `http`, `www` ou `.com`; todos terminam com "A clínica nunca pede dinheiro, Pix ou senhas."; usa só o primeiro nome; "amanhã" para consulta às 23h30 local do dia seguinte; nunca cita o profissional.
- [ ] Testes de integração do job (canal falso que conta envios): rodar duas vezes seguidas envia uma vez; **duas execuções simultâneas** enviam uma vez; remarcar gera lembrete novo e o antigo não sai; consulta criada 3 h antes não recebe "lembrete de 24 h" (`IGNORADO`); `NAO_VAI` não recebe lembrete; cancelada não recebe; paciente anonimizado → `IGNORADO`; falha `retryable` volta para `PENDENTE` até 3 vezes e depois `FALHOU`; `ENVIANDO` há 16 min vira `FALHOU` sem reenvio; `no_destination` → `SEM_DESTINO`.
- [ ] `WebPushChannel`: envia para todas as inscrições do paciente; 404/410 apaga a inscrição; sem inscrição → `no_destination`. Stubs `SmsChannel` e `WhatsAppChannel` devolvem `failed` não recuperável com mensagem "canal não configurado" e trazem comentário de como implementar.

### Task 11: Rota de cron e log no admin

**Files:** `src/app/api/cron/lembretes/route.ts`, `/admin/lembretes`, `vercel.json`, `scripts/cron.ts`.

- [ ] Rota aceita `GET` e `POST` com `Authorization: Bearer ${CRON_SECRET}` (comparação em tempo constante); sem segredo → 401. Teste: 401 sem cabeçalho, 200 com.
- [ ] `/admin/lembretes`: tabela paginada com paciente (primeiro nome), tipo, canal, horário, status, erro; filtro por status; `SEM_DESTINO` em destaque. `scripts/cron.ts` chama a rota a cada 10 min (uso em Docker).
- [ ] **Commit etapa 5:** `feat: add idempotent reminders with pluggable channels`

---

## Etapa 6 — PWA

### Task 12: Manifest, service worker e push

**Files:** `src/app/manifest.ts`, `public/sw.js`, `public/icons/*`, `src/app/(paciente)/notificacoes/page.tsx`, `src/app/api/push/inscricao/route.ts`, `src/app/offline/page.tsx`.

- [ ] Manifest pt-BR (`display: standalone`, `start_url: /inicio`, ícones 192/512 e maskable). `sw.js`: `push` → `showNotification(title, { body })`; `notificationclick` → foca/abre `/inicio`; `fetch` de navegação com falha de rede → página offline. Nenhum cache de página autenticada.
- [ ] `/notificacoes`: botão "Ativar lembretes"; orientação para iPhone ("No iPhone, primeiro coloque o aplicativo na tela de início: toque em Compartilhar e depois em Adicionar à Tela de Início."); estados "ativado" e "bloqueado" com instrução.
- [ ] Rota de inscrição: `requireSession(["PATIENT"])`, checagem de `Origin`, Zod, upsert por (`patientId`, `endpoint`). Teste: sem sessão → 401; `Origin` de fora → 403.
- [ ] **Commit etapa 6:** `feat: add installable pwa with web push`

---

## Etapa 7 — LGPD e auditoria

### Task 13: LGPD e auditoria

**Files:** `src/features/pacientes/lgpd.ts` + teste, `/admin/pacientes/[id]`, `/admin/auditoria`, `/admin/pacientes/[id]/exportar/route.ts`.

**Produces:** `exportarPaciente(actor, id): Promise<ExportacaoPaciente>`; `anonimizarPaciente(actor, id)`; `excluirPaciente(actor, id)`; `encerrarSessoes(actor, id)`.

- [ ] Testes: anonimizar zera `name`/`phone`, apaga sessões, push e OTP, mantém consultas; excluir remove tudo do paciente e deixa uma linha de auditoria só com o id; exportação contém nome, telefone, consultas e lembretes e nada de outro paciente; toda função grava auditoria; `details` da auditoria nunca contém telefone completo.
- [ ] Telas com confirmação em página própria. `/admin/auditoria` paginada.
- [ ] **Commit etapa 7:** `feat: add audit log and lgpd tools`

---

## Etapa 8 — Testes de ponta a ponta e documentação

### Task 14: Playwright, axe e documentos

**Files:** `playwright.config.ts`, `e2e/{paciente,admin,autorizacao}.spec.ts`, `README.md`, `docs/requisitos.md`, `Dockerfile`.

- [ ] E2E em viewport 360×740: login por OTP (código lido do banco de teste via provider de teste), telefone compartilhado → "Quem é você?", início mostra a próxima consulta por extenso, "Vou comparecer", histórico; admin cria consulta e vê conflito; paciente não abre `/admin/*`, profissional não abre `/admin/pacientes`. axe sem violações AA em todas as telas do paciente e nas principais do admin. Alvos de toque ≥ 56 px verificados nas telas do paciente.
- [ ] README (rodar local, variáveis, trocar canal, túnel para a demo, deploy Vercel e Docker, agendador externo, decisões). `docs/requisitos.md` com RF/RNF/ODS → arquivos.
- [ ] **Commit etapa 8:** `test: add e2e flows with accessibility checks and docs`
