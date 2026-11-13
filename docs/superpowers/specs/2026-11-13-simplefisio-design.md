# SimpleFisio — design do MVP

Data: 13/11/2026. Status: aguardando aprovação.

## 1. Intenção

Sistema de agendamento e lembretes para a ala de Fisioterapia da clínica-escola da Universidade Católica. A maioria dos pacientes é idosa e o sistema legado é difícil para eles. O SimpleFisio funciona sozinho, sem integração com o legado.

Por quê:

- **ODS 3**: menos faltas e mais adesão ao tratamento, por meio de lembretes e de uma tela que diz claramente quando é a próxima consulta.
- **ODS 10**: inclusão digital de idosos, com interface adaptada.
- Os idosos têm medo de golpes e muitos já foram vítimas. O sistema guarda o mínimo de dados e precisa transmitir confiança em cada mensagem e tela.

Esta fase entrega um MVP para a apresentação AT4, estruturado para virar uso real depois.

## 2. Objetivos, não objetivos e antiobjetivos

**Objetivos**

- RF01: três perfis (PACIENTE, PROFISSIONAL, ADMIN) com autorização checada no servidor.
- RF02: lembretes automáticos, idempotentes, com canal trocável por configuração.
- RF03: histórico de consultas do paciente (não é prontuário).
- Agenda feita pelo admin: criar, remarcar, cancelar, recorrência, bloqueio de conflito.
- RNF01: minimização de dados, auditoria, funções de LGPD.
- RNF02: WCAG 2.2 AA e as regras extras para idosos, listadas por inteiro na seção 9.
- PWA instalável, com Web Push.

**Não objetivos** (fora do escopo): prontuário ou evolução clínica, pagamentos, chat interno, integração com o legado, autocadastro de pacientes, teleconsulta, tela de 2FA (só a estrutura).

**Antiobjetivos** (fariam o projeto falhar mesmo funcionando)

- Guardar do paciente qualquer coisa além de nome e telefone.
- Mensagens com links, ou que se pareçam com golpe.
- Dados fixos no código ou segurança "de mentira" fora do modo de desenvolvimento.
- Telas que dependam de gestos escondidos, texto pequeno ou ícone sem texto.
- O mesmo lembrete enviado duas vezes.

## 3. Restrições

- Stack decidida pelo grupo: Next.js (App Router) + TypeScript, PostgreSQL + Prisma, Tailwind CSS, Vitest, Playwright + axe, docker-compose para o Postgres local.
- Fuso fixo `America/Sao_Paulo`; interface inteira em pt-BR.
- Hospedável em Vercel + Postgres gerenciado (Neon/Supabase) ou via Docker.
- Vercel Cron no plano gratuito roda só uma vez por dia. O lembrete de 2 h antes precisa de um agendador externo (GitHub Actions, cron-job.org) ou de node-cron no Docker.
- Web Push no iPhone só funciona com o PWA instalado (iOS 16.4+).
- O canal definitivo dos lembretes ainda não foi decidido pelo grupo.

## 4. Abordagens

### Autenticação (decidido pelo grupo: opção 1)

1. **Sessão própria** — escolhida. Tabela `Session` no Postgres, token aleatório guardado só como hash, cookie httpOnly. OTP, limites e a tela "Quem é você?" seriam código nosso de qualquer forma. Encerrar sessões é apagar linhas. Custo: código de segurança escrito por nós, o que exige testes cuidadosos.
2. **Better Auth** — descartada. Tem OTP por telefone e 2FA prontos, mas exige e-mail no usuário e telefone único. Conflita com a minimização e com o telefone compartilhado.
3. **Auth.js** — descartada. Login por senha só funciona com sessão JWT, sem revogação no servidor.

### Telefone compartilhado (decidido pelo grupo: opção 2)

O telefone não é único. Depois do OTP, se houver mais de um paciente ativo naquele número, aparece a tela "Quem é você?" com um botão grande por nome. Alternativas descartadas: telefone único (a recepção não conseguiria cadastrar um casal) e telefone de responsável separado (guardaria dado de terceiro).

Uso no mesmo aparelho (meu): quando o número da sessão tem mais de um paciente ativo, a tela Início mostra o botão "Trocar de pessoa", que volta para "Quem é você?" sem pedir novo código enquanto a sessão valer. A sessão guarda o telefone verificado e o paciente escolhido; a troca só aceita pacientes daquele telefone. Ativar notificações inscreve o aparelho para o paciente da vez; cada um ativa uma vez. Como o lembrete começa com o primeiro nome, os dois recebem os seus no mesmo aparelho sem confusão. A tela Início também tem um botão "Sair", com confirmação.

## 5. Decisões de arquitetura

Itens marcados com (meu) são escolhas do implementador, não do grupo. Podem ser revistas.

- **Escrita (meu):** Server Actions validadas com Zod. Regras de negócio em funções puras dentro de `src/features/*`; acesso a banco e envio de mensagens ficam nas bordas.
- **Autorização (meu):** uma função `requireSession(perfis)` chamada no começo de toda página, action e rota. Consultas de paciente sempre filtram por `patientId` da sessão. Nada depende de esconder botão.
- **Conflito de horário (meu):** restrição de exclusão no Postgres (`btree_gist`, `tstzrange(starts_at, ends_at)`), uma para profissional e outra para sala, ignorando consultas canceladas. Vai numa migration SQL escrita à mão, porque o Prisma não expressa isso. A aplicação também checa antes, para dar mensagem amigável. O banco garante o caso de dois admins salvando ao mesmo tempo.
- **Lembretes idempotentes (meu):** tabela `Reminder` com `dedupeKey` única. Toda mensagem nasce como linha `PENDENTE` (padrão outbox); só envia quem conseguir mudar a linha de `PENDENTE` para `ENVIANDO`. Detalhes na seção 8.
- **Canal ativo (meu):** variável de ambiente `NOTIFICATION_CHANNEL` (`console`, `webpush`, `sms`, `whatsapp`). Fica em ambiente, e não no painel, para o admin não ativar um stub por engano.
- **Agendador (meu):** rota `POST /api/cron/lembretes` protegida por `CRON_SECRET` no cabeçalho `Authorization`. Quem chama é detalhe de deploy: Vercel Cron, GitHub Actions ou um pequeno processo node-cron no Docker. Frequência recomendada: a cada 10 minutos.
- **Rate limiting (meu):** contagem em tabela do Postgres (`RateLimitEvent`), com chave em hash. Sem Redis, para funcionar em serverless sem serviço extra.
- **Senha da equipe (meu):** argon2id via `@node-rs/argon2`.
- **Datas (meu):** banco em UTC (`timestamptz`); conversão e texto por extenso centralizados em `src/lib/datas.ts`, sempre em `America/Sao_Paulo`.
- **Service worker (meu):** escrito à mão e pequeno: recebe push, mostra notificação, abre o app ao tocar e serve uma tela offline. Não faz cache de páginas com dados de paciente.
- **Segurança web (meu):** CSP com nonce, HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `frame-ancestors 'none'`. CSRF: cookies `sameSite=lax`, checagem de `Origin` nativa das Server Actions e checagem explícita nas rotas de API.
- **Logs (meu):** logger JSON próprio e pequeno, com função de máscara (`(62) 9****-1234`). Telefone completo, código OTP e tokens nunca entram em log.
- **2FA futuro (meu):** campos `twoFactorEnabled` e `totpSecretEnc` em `User`, e o login da equipe já passa por uma etapa "segundo fator" que hoje é pulada.
- **Testes de integração (meu):** Vitest contra um Postgres real do docker-compose, em banco separado (`simplefisio_test`). Sem mock do banco, porque a regra de conflito e a idempotência vivem nele.
- **Versões (meu):** últimas versões estáveis de Next.js, Prisma e Tailwind no momento da instalação, conferidas na documentação antes de usar.

## 6. Modelo de dados

Todos os ids são `cuid`. Todas as tabelas têm `createdAt`.

| Tabela | Campos principais | Observações |
|---|---|---|
| `User` | `name`, `displayName`, `email` (único), `passwordHash`, `role` (`ADMIN` \| `PROFISSIONAL`), `active`, `twoFactorEnabled`, `totpSecretEnc?` | Equipe. `displayName` é como o paciente lê: "a fisioterapeuta Ana". |
| `Patient` | `name?`, `phone?` (E.164, indexado, **não único**), `active`, `anonymizedAt?` | Único dado pessoal do paciente. `name` e `phone` ficam nulos após anonimizar. |
| `Room` | `name`, `active` | Opcional na consulta. |
| `AppointmentSeries` | `weekdays` (int[]), `startTime`, `weeks`, `createdById` | Só registra a regra; as consultas são linhas normais. |
| `Appointment` | `patientId`, `professionalId`, `roomId?`, `startsAt`, `endsAt`, `status`, `patientResponse?` (`VAI` \| `NAO_VAI`), `respondedAt?`, `seriesId?`, `createdById`, `updatedAt` | `status`: `AGENDADA`, `CONFIRMADA`, `REALIZADA`, `FALTOU`, `CANCELADA`. Restrições de exclusão por profissional e por sala. |
| `OtpChallenge` | `phone`, `codeHash` (HMAC-SHA256 com segredo do servidor), `expiresAt`, `attempts`, `consumedAt?` | Validade de 10 min, máximo de 5 tentativas. Apagado pelo job depois de 24 h. |
| `Session` | `tokenHash` (único), `kind` (`PATIENT` \| `STAFF`), `verifiedPhone?`, `patientId?`, `userId?`, `expiresAt`, `lastSeenAt` | Paciente: 90 dias (configurável). Equipe: 8 h. |
| `PushSubscription` | `patientId`, `endpoint`, `p256dh`, `auth` | Único por (`patientId`, `endpoint`): o mesmo aparelho pode servir a dois pacientes. Apagada quando o serviço de push responde 404/410. |
| `Reminder` | `appointmentId`, `kind`, `dedupeKey` (único), `channel`, `status`, `scheduledFor`, `sentAt?`, `attempts`, `error?` | É a fila e também o log de envios. |
| `ClinicSettings` | `clinicName`, `officialPhone`, `officialWhatsapp`, `whatsappGreeting`, `reminderOffsetsMinutes` (int[], padrão `[1440, 120]`), `patientSessionDays` (90), `defaultDurationMinutes` (50) | Uma linha só. Criada pelo seed, editada pelo admin. |
| `AuditLog` | `actorUserId`, `action`, `entityType`, `entityId`, `details` (JSON) | `details` nunca leva telefone completo. |
| `RateLimitEvent` | `keyHash`, `createdAt` | Chaves: telefone, IP, e-mail de login. Limpa pelo job. |

**Transições de status**

- `AGENDADA → CONFIRMADA`: paciente toca "Vou comparecer", ou a equipe confirma.
- `AGENDADA | CONFIRMADA → REALIZADA | FALTOU`: profissional ou admin, só depois do horário de início.
- `AGENDADA | CONFIRMADA → CANCELADA`: só admin.
- "Não vou poder ir" **não cancela**. Grava `patientResponse = NAO_VAI`, destaca a consulta no painel e mostra ao paciente o botão para ligar. A recepção decide se cancela ou remarca.
- (meu) O paciente responde só sobre a próxima consulta e pode mudar a resposta até o horário de início. Trocar de "Vou" para "Não vou" devolve o status de `CONFIRMADA` para `AGENDADA`; o caminho inverso confirma de novo.
- (meu) Consulta com `NAO_VAI` não recebe mais lembretes de antecedência. Se o paciente voltar para "Vou", os lembretes ainda não vencidos voltam a valer.
- Remarcar altera `startsAt`/`endsAt` da mesma consulta, volta o status para `AGENDADA` e limpa `patientResponse`.

**Anonimizar x excluir**

- **Anonimizar:** `name` e `phone` viram nulo, `anonymizedAt` é preenchido; sessões, inscrições de push e desafios OTP são apagados. As consultas ficam, sem identidade, para estatística de faltas.
- **Excluir de vez:** apaga o paciente e tudo ligado a ele (consultas, lembretes, sessões, push). A auditoria guarda só "paciente excluído" com o id.

## 7. Autenticação

**Paciente**

1. Tela "Entrar": campo de celular com máscara e teclado numérico. Botão "Receber código".
2. O servidor confere os limites (3 códigos por telefone a cada 15 min; 10 por IP por hora), gera 6 dígitos, grava o hash e chama o `SmsProvider`.
3. Tela do código: campo com `autocomplete="one-time-code"`, aviso "O código vale por 10 minutos" e botão "Enviar novo código".
4. Código certo: se há um paciente ativo no número, cria a sessão. Se há mais de um, grava um cookie curto e assinado (10 min) e mostra "Quem é você?".
5. Sessão: token aleatório de 32 bytes, guardado como SHA-256. Cookie `httpOnly`, `secure` em produção, `sameSite=lax`.

Texto do SMS: "Clínica de Fisioterapia [nome]: seu código é 123456. Nunca passe este código para ninguém, nem para quem diz ser da clínica."

`SmsProvider` tem duas implementações: `ConsoleSmsProvider` (imprime o código; recusa rodar com `NODE_ENV=production`) e `HttpSmsProvider` (stub com TODO para Twilio/Zenvia/AWS SNS). A escolha é pela variável `SMS_PROVIDER`.

**Equipe:** e-mail + senha, sessão de 8 h, limite de tentativas por e-mail e por IP, mensagem de erro única para e-mail ou senha errados. As contas são criadas pelo admin; o primeiro admin vem do seed, com senha lida de variável de ambiente.

Número não cadastrado e ambiente da demonstração: ver seção 13.

## 8. Lembretes

**Interfaces**

```ts
interface NotificationChannel {
  readonly name: "console" | "webpush" | "sms" | "whatsapp";
  send(message: ReminderMessage, recipient: Recipient): Promise<SendResult>;
}
type SendResult =
  | { status: "sent" }
  | { status: "no_destination" }          // ex.: paciente sem push ativo
  | { status: "failed"; error: string; retryable: boolean };
```

Implementados agora: `WebPushChannel` (biblioteca `web-push`, chaves VAPID em ambiente) e `ConsoleChannel`. Stubs documentados: `SmsChannel` e `WhatsAppChannel` (API oficial do WhatsApp Business).

**Tipos de mensagem (`kind`)**: `LEMBRETE` (por antecedência), `CRIADA`, `REMARCADA`, `CANCELADA`, `SERIE_CRIADA`, `SERIE_CANCELADA`.

Série recorrente (meu): criar uma série manda **uma** mensagem-resumo ("toda terça e quinta às 14h, de 17 de novembro a 8 de janeiro"), e não uma por consulta. O admin pode cancelar "só esta" ou "esta e as próximas da série"; a segunda opção também manda uma mensagem só. Remarcação é sempre de uma consulta por vez. Os lembretes de antecedência continuam sendo por consulta. Chave de deduplicação das mensagens de série: `série : tipo : data e hora da ação`.

**Chave de deduplicação**

- Lembrete: `consulta : LEMBRETE : antecedência em minutos : horário de início`.
- Evento: `consulta : tipo : horário de início`.

O horário de início faz parte da chave. Remarcar gera lembretes novos, e o mesmo lembrete nunca sai duas vezes.

**Fluxo**

1. Ao criar, remarcar ou cancelar, a action grava a linha `Reminder` `PENDENTE` na mesma transação da consulta. Depois da transação, tenta enviar na hora. Se o envio falhar, a action não falha: o job pega depois.
2. O job, a cada execução: (a) para cada antecedência configurada, cria linhas `PENDENTE` das consultas `AGENDADA`/`CONFIRMADA` que entraram na janela, com `ON CONFLICT DO NOTHING`; (b) processa as pendentes.
3. Processar = `UPDATE ... SET status = 'ENVIANDO' WHERE id = ? AND status = 'PENDENTE'`. Só quem alterar a linha envia. Resultado: `ENVIADO`, `SEM_DESTINO` ou `FALHOU`.
4. Falha recuperável volta para `PENDENTE` até 3 tentativas. Linha parada em `ENVIANDO` por mais de 15 min vira `FALHOU` sem reenvio: na dúvida, o sistema prefere não mandar duas vezes.
5. Lembrete atrasado em mais de 60 min, ou cujo horário previsto é anterior à criação ou remarcação da consulta, é marcado `IGNORADO`. Isso evita "lembrete de 24 h" junto com o aviso de consulta criada para o dia seguinte.

**Textos** (sem link, só primeiro nome, dia, horário e clínica):

- Lembrete: "Olá, Maria. Lembrete da Clínica de Fisioterapia [nome]: você tem consulta amanhã, quinta-feira, 20 de novembro, às 14h. Para ver os detalhes, abra o aplicativo pelo ícone na tela do seu celular. A clínica nunca pede dinheiro, Pix ou senhas."
- Criada, remarcada e cancelada seguem o mesmo molde.

**Painel "Lembretes" (admin):** lista com canal, horário, status e erro. `SEM_DESTINO` aparece em destaque, para a recepção saber para quem ligar.

## 9. Telas

### Paciente

Navegação fixa com 4 itens grandes: **Início**, **Minhas consultas**, **Histórico**, **Falar com a clínica**. Rodapé fixo e discreto: "A clínica nunca pede dinheiro, Pix ou senhas por mensagem." Botão "Aumentar letra" no topo (três tamanhos, lembrado no aparelho).

| Rota | Conteúdo | Ação principal |
|---|---|---|
| `/entrar` | Campo de celular | Receber código |
| `/entrar/codigo` | Campo de 6 dígitos, validade, "Enviar novo código" | Entrar |
| `/entrar/quem` | Um botão por paciente do número | Escolher nome |
| `/inicio` | Cartão da próxima consulta por extenso | Vou comparecer |
| `/consultas` | Próximas consultas em lista | — |
| `/historico` | Consultas passadas: data, horário, profissional, status | — |
| `/falar` | "Ligar para a clínica" (`tel:`), "Falar no WhatsApp" (`wa.me`) | Ligar |
| `/e-a-clinica` | "Como saber se é mesmo a clínica?" com os números oficiais | — |
| `/notificacoes` | Ativar lembretes; orientação para iPhone | Ativar lembretes |
| `/privacidade` | O que guardamos, por quê, como pedir exclusão (pública) | — |

Esboço de `/inicio` em 360 px:

```
┌──────────────────────────────┐
│ Olá, Maria        [Aumentar  │
│                     letra]   │
│                              │
│ SUA PRÓXIMA CONSULTA         │
│ ┌──────────────────────────┐ │
│ │ Quinta-feira,            │ │
│ │ 20 de novembro,          │ │
│ │ às 14h                   │ │
│ │ com a fisioterapeuta Ana │ │
│ └──────────────────────────┘ │
│ ┌──────────────────────────┐ │
│ │     Vou comparecer       │ │
│ └──────────────────────────┘ │
│ ┌──────────────────────────┐ │
│ │   Não vou poder ir       │ │
│ └──────────────────────────┘ │
│                              │
│ A clínica nunca pede         │
│ dinheiro, Pix ou senhas.     │
├──────────────────────────────┤
│ Início │Consultas│Histórico│ │
│        │         │  Falar    │
└──────────────────────────────┘
```

"Não vou poder ir" pede confirmação numa tela própria (sem pop-up) e depois mostra "Avisamos a clínica. Para marcar outro dia, ligue:" com o botão de ligar.

Regras de usabilidade (lista completa do RNF02):

- WCAG 2.2 nível AA.
- Fonte base de 20 px, botão "Aumentar letra", alto contraste, nenhum texto cinza-claro.
- Botões com no mínimo 56 px de altura, sempre com texto, nunca só ícone.
- Uma ação principal por tela; navegação com no máximo 4 itens fixos e grandes.
- Próxima consulta escrita por extenso na tela inicial.
- Linguagem simples, sem jargão ("Entrar", não "Login").
- Sem gestos escondidos, carrosséis, pop-ups inesperados ou limite de tempo, exceto a validade do OTP, com aviso claro e "Enviar novo código".
- Confirmação antes de ações importantes; mensagens de erro que dizem o que fazer ("O número parece incompleto. Confira se colocou o DDD.").
- Máscara automática no telefone, `inputmode="numeric"`, `autocomplete="one-time-code"` no OTP.
- Aviso fixo e discreto: "A clínica nunca pede dinheiro, Pix ou senhas por mensagem."
- Funcionar em Android simples e em 360 px de largura.
- Painel de admin e profissional pode ser mais denso, mas continua claro e acessível.

LGPD no painel se limita a exportar, anonimizar e excluir. Não há registro de consentimento nem campo novo no paciente.

### Profissional

| Rota | Conteúdo |
|---|---|
| `/equipe/entrar` | E-mail e senha |
| `/profissional/agenda` | Agenda própria por dia e semana; marcar "Realizada" ou "Faltou"; ver resposta do paciente |

### Admin

| Rota | Conteúdo |
|---|---|
| `/admin/agenda` | Agenda por dia/semana, filtro por profissional; criar, remarcar, cancelar; recorrência; destaque para "Não vou poder ir" |
| `/admin/pacientes` | Cadastro (nome e celular); encerrar sessões; exportar dados (JSON); anonimizar; excluir |
| `/admin/profissionais` | Cadastro de equipe e perfis |
| `/admin/salas` | Cadastro de salas |
| `/admin/lembretes` | Log de envios |
| `/admin/auditoria` | Quem fez o quê e quando |
| `/admin/configuracoes` | Nome da clínica, números oficiais, mensagem inicial do WhatsApp, antecedências, duração da sessão do paciente |

Recorrência: ao criar "toda terça e quinta às 14h por 8 semanas", o sistema checa todas as datas antes de gravar. Se alguma conflitar, nada é criado e a tela lista as datas em conflito.

## 10. Estrutura de pastas

```
prisma/
  schema.prisma
  migrations/            (inclui a migration SQL das restrições de exclusão)
  seed.ts
src/
  app/
    (paciente)/          entrar, inicio, consultas, historico, falar,
                         e-a-clinica, notificacoes, privacidade
    (equipe)/            equipe/entrar, profissional/*, admin/*
    api/cron/lembretes/route.ts
    api/push/inscricao/route.ts
    manifest.ts
  features/
    auth/                otp, sessao, senha, limites, sms/
    agenda/              consultas, conflito, recorrencia, status
    lembretes/           canais/, fila, textos, job
    pacientes/           cadastro, lgpd
    auditoria/
    configuracoes/
  components/            botões, cartões, navegação, campo de telefone
  lib/                   db, env (Zod), datas, telefone, logger
public/
  sw.js, icons/
e2e/                     Playwright + axe
docs/
  requisitos.md
docker-compose.yml, Dockerfile, .env.example, README.md
```

Testes de unidade e integração ficam ao lado do arquivo testado (`conflito.test.ts` junto de `conflito.ts`).

## 11. Etapas (um commit por etapa)

1. **Base e banco:** projeto Next.js, Tailwind, Prisma, docker-compose, schema, migrations, `env.ts`, seed.
2. **Autenticação:** OTP, "Quem é você?", sessão, login da equipe, limites, `requireSession`, headers de segurança.
3. **Agenda do admin:** cadastros, agenda, criar/remarcar/cancelar, conflito, recorrência, agenda do profissional e status.
4. **Área do paciente:** início, consultas, histórico, falar com a clínica, "Como saber se é a clínica?", aumentar letra, resposta "Vou / Não vou".
5. **Lembretes:** canais, fila, job, rota de cron, log no admin, configurações.
6. **PWA:** manifest, ícones, service worker, tela de ativar notificações, inscrição de push.
7. **LGPD e auditoria:** log de auditoria, exportar, anonimizar, excluir, encerrar sessões, página de privacidade.
8. **Testes e polimento:** Playwright + axe em 360 px, README, `docs/requisitos.md`, Dockerfile.

Cada etapa já entra com seus testes de unidade e integração. A etapa 8 cobre os fluxos de ponta a ponta.

**Testes críticos:** login por OTP (código certo, errado, vencido, limite); criação de consulta com conflito, inclusive duas gravações simultâneas; job de lembretes rodando duas vezes sem duplicar; cada perfil barrado nas rotas e actions dos outros, e paciente barrado nos dados de outro paciente; histórico do paciente.

## 12. Deixado para o implementador

- Componentes visuais e paleta, desde que respeitem as regras da seção 9.
- Formato exato do JSON de exportação.
- Paginação das listas do admin.
- Nomes internos de funções e arquivos dentro de cada feature.

## 13. Pontos decididos pelo grupo na revisão

1. **Demonstração AT4.** Roda em modo de desenvolvimento no notebook, exposta por um túnel HTTPS (ex.: Cloudflare Tunnel), sem custo. O celular instala o PWA e recebe push pelo endereço do túnel; o código de entrada aparece no terminal. O provedor real de SMS continua como stub nesta fase. Consequência: uma versão publicada só aceita login de paciente depois que o grupo escolher e configurar um provedor de SMS. O README explica o túnel e esse limite.
2. **Número não cadastrado no login.** A resposta é sempre igual: "Se este número estiver cadastrado, o código chega em instantes", com a ajuda "Não chegou? Confira o número ou ligue para a clínica" na tela do código. Para número desconhecido, o servidor aplica os mesmos limites, mostra a mesma tela e não envia SMS. Motivo: saber que um telefone é de paciente da fisioterapia já é dado de saúde.
