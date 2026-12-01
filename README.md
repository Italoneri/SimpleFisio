# SimpleFisio

Agendamento e lembretes para a ala de Fisioterapia da clínica-escola. Feito para pacientes idosos: letra grande, uma ação por tela, nada de link em mensagem e o mínimo de dados guardados (só nome e celular).

- **Paciente:** entra com o código de 6 números que a recepção entrega em mãos, vê a próxima consulta por extenso, avisa se vai ou não, consulta o histórico, avalia a consulta que passou e fala com a clínica.
- **Recepção (admin):** cadastra pacientes (em página própria, `/admin/pacientes/novo`) e as contas da equipe; marca, remarca e cancela consultas (com recorrência e bloqueio de conflito); marca presença e falta; vê as avaliações das consultas e liga para quem pediu contato; suspende o atendimento num intervalo e vê quem precisa de ligação; entrega os códigos de entrada; acompanha o envio dos lembretes; usa as ferramentas de LGPD e a auditoria.

A clínica-escola atende com estagiários, e a rotatividade é grande. Por isso o aplicativo não diz com quem nem em qual sala o paciente será atendido: o objetivo é levar o idoso até a recepção na hora certa.

O desenho completo está em [`docs/superpowers/specs/2026-11-13-simplefisio-design.md`](docs/superpowers/specs/2026-11-13-simplefisio-design.md). A ligação entre cada requisito e o código está em [`docs/requisitos.md`](docs/requisitos.md).

## Rodar no computador

Precisa de Node.js 20.9 ou mais novo (testado no 24), pnpm 9 e Docker.

```bash
pnpm install
cp .env.example .env        # depois troque os segredos (veja "Variáveis de ambiente")
pnpm db:up                  # Postgres 17 na porta 5433
pnpm db:deploy              # cria as tabelas
pnpm db:seed                # admin + dados fictícios (com SEED_DEMO="true" no .env)
pnpm dev                    # http://localhost:3000
```

Para entrar:

- **Equipe:** `http://localhost:3000/equipe/entrar`, com o e-mail e a senha de `SEED_ADMIN_EMAIL` e `SEED_ADMIN_PASSWORD`. O seed cria só essa conta de recepção (e, com `SEED_DEMO="true"`, pacientes e consultas fictícios).
- **Paciente:** gere o código em `/admin/pacientes` (aparece ao cadastrar o paciente ou em "Gerar novo código do paciente" e "Gerar novo código dos responsáveis" na página dele; vale 24 horas e uma vez só). Depois abra `http://localhost:3000/entrar`, digite o celular, por exemplo `(62) 90000-0002`, e o código. O número `(62) 90000-0001` é de um casal e mostra a tela "Quem é você?".

### Entrada do paciente

Não existe SMS nem WhatsApp automático: a clínica não terá nada que gere custo. A única entrada é o código que a recepção gera e entrega em mãos. Ao gerar, o painel mostra este roteiro, que a recepção segue com o paciente:

1. Peça para o paciente instalar o aplicativo na tela inicial.
2. Peça para abrir o aplicativo pelo ícone.
3. Só então digitar o celular e o código.

Motivo: no iPhone, o aplicativo instalado não divide o login com o Safari, e o código é de uso único. Quem entra pelo Safari e depois instala precisa de um código novo.

O código vale 24 horas, uma vez só, com 5 tentativas. Tentativas erradas também contam por IP (20 a cada 15 minutos); entradas certas não contam, porque no Wi-Fi da clínica todos saem pelo mesmo IP.

Os lembretes saem quando a rota de cron é chamada. Em desenvolvimento, chame à mão ou deixe o agendador rodando em outro terminal:

```bash
pnpm cron                   # chama a rota a cada 10 minutos
```

## Variáveis de ambiente

Todas são validadas em `src/lib/env.ts`; o app não sobe se faltar alguma obrigatória.

| Variável | Obrigatória | Para que serve |
| --- | --- | --- |
| `DATABASE_URL` | sim | Conexão com o Postgres. |
| `SESSION_SECRET` | sim | Assina o cookie curto da tela "Quem é você?". Mínimo de 32 caracteres. |
| `OTP_PEPPER` | sim | Segredo usado no hash do código de entrada. Mínimo de 32 caracteres. |
| `CRON_SECRET` | sim | Protege a rota `/api/cron/lembretes`. Mínimo de 16 caracteres. |
| `TRUSTED_PROXY_HOPS` | não (padrão 1) | Quantos proxies seus ficam na frente do app. Vercel, túnel ou nginx: 1. Acesso direto: 0. Usado para limitar tentativas por IP. |
| `NOTIFICATION_CHANNEL` | não (padrão `console`) | Canal dos lembretes: `console` (desenvolvimento) ou `webpush`. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | só com `webpush` | Chaves do Web Push. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | só no seed | Primeiro administrador. Senha com 10 caracteres ou mais. |
| `SEED_DEMO` | não (padrão `false`) | `true` faz o seed criar também pacientes e consultas fictícios. Nunca em produção. |

Gere cada segredo com `openssl rand -base64 48`. O arquivo `.env` nunca vai para o git.

## Trocar o canal dos lembretes

O canal fica em variável de ambiente, e não no painel, para ninguém ativar por engano um canal que ainda não funciona.

| `NOTIFICATION_CHANNEL` | Situação |
| --- | --- |
| `console` | Escreve o lembrete no terminal. Para desenvolvimento; em produção recusa o envio e o lembrete aparece como "Falhou". |
| `webpush` | Funciona. Notificação do aplicativo instalado, sem custo. |

Para ligar o Web Push:

```bash
pnpm dlx web-push generate-vapid-keys
```

Coloque as duas chaves em `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`, um contato em `VAPID_SUBJECT` (por exemplo `mailto:recepcao@clinica.exemplo`) e defina `NOTIFICATION_CHANNEL="webpush"`. O paciente ativa em Início → "Lembretes no celular". No iPhone, o aplicativo precisa estar na tela de início (iOS 16.4 ou mais novo). Em Admin → Pacientes, a lista e a ficha mostram "Lembretes no celular: Ativado em 12/11" ou "Não ativado" (conta também o aparelho de um responsável), e o filtro "Só quem não ativou os lembretes" mostra para quem ligar antes de qualquer envio. Em Admin → Lembretes, a linha só fica em destaque ("Paciente sem canal ativo") depois que um lembrete foi tentado e não tinha para onde ir. "Ativado" continua valendo até um envio falhar: quem desliga as notificações ou desinstala o app segue como ativado até lá.

Um canal novo é uma classe que implementa `NotificationChannel` (`src/features/lembretes/canais/tipos.ts`) e uma linha em `canais/index.ts`.

## Demonstração no celular (túnel HTTPS)

Instalar o aplicativo e receber push exige HTTPS. Para a apresentação, o app roda no notebook e um túnel gratuito dá o endereço público:

```bash
pnpm dev
cloudflared tunnel --url http://localhost:3000
```

Abra no celular o endereço `https://….trycloudflare.com` que o `cloudflared` mostrar. O código de entrada é gerado pelo admin no painel, como em produção. Mantenha `TRUSTED_PROXY_HOPS="1"`.

O `next.config.ts` já libera `*.trycloudflare.com` para o modo de desenvolvimento. Se usar outro serviço de túnel, acrescente o domínio dele em `allowedDevOrigins`.

## Publicar

### Vercel + Postgres gerenciado

1. Crie o banco (Neon ou Supabase) e copie a URL de conexão.
2. Crie o projeto na Vercel a partir do repositório e preencha as variáveis de ambiente da tabela acima.
3. Aplique as migrations uma vez, do seu computador: `DATABASE_URL="<url do banco>" pnpm db:deploy`. Para criar o primeiro admin, rode também `pnpm db:seed` com `SEED_ADMIN_*` definidos e `SEED_DEMO="false"`: assim ele cria só as configurações e o admin, sem pacientes nem consultas fictícios.
4. Configure o agendador (abaixo).

### VM própria (Oracle Cloud)

`deploy/oracle/` sobe app, Postgres, agendador e backup diário com um `docker compose up`, atrás do Caddy do Fluxo na mesma VM (ou de um Caddy próprio). Passo a passo em [deploy/oracle/README.md](deploy/oracle/README.md).

### Docker

A mesma imagem serve para o app e para o agendador. Ao subir, o contêiner aplica as migrations pendentes.

```bash
docker build -t simplefisio .
docker run -d --name simplefisio --env-file .env -p 3000:3000 simplefisio
docker run -d --name simplefisio-cron --env-file .env -e APP_URL=http://<endereço do app>:3000 simplefisio pnpm cron
```

No `.env` usado pelo contêiner, escreva os valores sem aspas e aponte `DATABASE_URL` para um Postgres que o contêiner alcance (não `localhost`). Coloque um proxy com HTTPS na frente: o cookie de sessão é `secure` em produção.

## Agendador dos lembretes

Os lembretes são criados e enviados quando alguém chama `POST /api/cron/lembretes` com o cabeçalho `Authorization: Bearer <CRON_SECRET>`. A chamada deve acontecer a cada 10 minutos. Rodar duas vezes, ou duas ao mesmo tempo, não duplica mensagem.

| Onde | Como |
| --- | --- |
| GitHub Actions (gratuito) | `.github/workflows/lembretes.yml` já está pronto. Cadastre os segredos `APP_URL` e `CRON_SECRET` em Settings → Secrets and variables → Actions. |
| Docker ou servidor próprio | `pnpm cron` (`scripts/cron.ts`), com `APP_URL` e `CRON_SECRET`. |
| Vercel Cron | Só no plano pago: o gratuito roda uma vez por dia, o que perde o lembrete de 2 horas antes. Por isso o projeto não traz `vercel.json`. |

Na mesma chamada, o cron apaga o texto dos comentários de avaliação com mais de 12 meses (a resposta traz `comentariosApagados`; se isso falhar, os lembretes seguem normalmente).

Avisos de consulta marcada, remarcada ou cancelada, e de atendimento suspenso, saem logo depois da ação da recepção; se o envio falhar, o agendador reenvia.

## Testes

```bash
pnpm db:test:prepare        # cria as tabelas no banco simplefisio_test (uma vez, e a cada migration nova)
pnpm test                   # unidade e integração (Vitest, com Postgres de verdade)
pnpm test:e2e               # ponta a ponta (Playwright em 360 px, com axe)
pnpm lint && pnpm typecheck
```

Os testes usam o arquivo `.env.test`, com `DATABASE_URL` apontando para `simplefisio_test`. O utilitário que esvazia o banco se recusa a rodar em qualquer outro. Na primeira vez, instale o navegador do Playwright com `pnpm exec playwright install chromium`.

## Como o código está organizado

```
src/features/     regras de negócio, por assunto
  auth/           código de entrada, sessão, login da equipe, limites de tentativa
  agenda/         consultas, conflito, recorrência, mudança de situação
  avaliacoes/     avaliação da consulta: regras, resposta do paciente, painel da recepção e CSV
  suspensao/      suspender atendimento, avisos da suspensão e "ciente" do paciente
  lembretes/      textos, fila, job e canais de envio
  pacientes/      cadastro e ferramentas de LGPD
  auditoria/      registro de quem fez o quê
src/app/          telas e rotas: (paciente), (equipe), api
src/components/   componentes de tela
src/lib/          ambiente, banco, datas, telefone, log
prisma/           schema, migrations e seed
e2e/              testes de ponta a ponta
```

## Decisões que vale conhecer

- **Só nome e celular do paciente e do responsável.** Nenhum outro dado pessoal é guardado, e o histórico não é prontuário.
- **Responsáveis.** Familiar ou cuidador (até 3 por paciente, nunca o próprio celular do paciente) vê as consultas e recebe os avisos de quem acompanha. Com responsável, o celular próprio do paciente é opcional e os avisos falam do paciente em terceira pessoa ("a consulta de Maria"). Os códigos de entrada estão no item seguinte; quem acompanha mais de uma pessoa escolhe em "De quem você quer ver as consultas?". Remover um responsável, trocar o celular dele ou trocar o celular do paciente tira o acesso do número antigo na hora (a sessão vai para outro paciente que o número ainda acompanha, ou é apagada). **Limitação aceita:** o aparelho do responsável só passa a receber os avisos de um paciente novo depois que ele abre o aplicativo pela primeira vez após o vínculo; por isso o roteiro da recepção vale também para ele. Até lá, os avisos desse paciente podem sair sem destino.
- **Dois códigos de entrada: o do paciente e o dos responsáveis.** O paciente tem um código só dele. Os responsáveis que acompanham só este paciente usam um código só, o mesmo para todos (cada um digita o próprio celular e o usa uma vez). Por que dois: com um código só para todos, um responsável poderia digitar o celular do paciente com esse código e entrar como se fosse ele. Um responsável pode entrar pelo celular de outro responsável do mesmo paciente (mesmas permissões; risco aceito). **Exceção:** quem tem outro cadastro na clínica (responsável de outro paciente, ou paciente ele mesmo) recebe um código só dele, porque, com o código compartilhado, um co-responsável digitaria o celular dele e abriria os outros pacientes pela tela "Quem é você?". O aviso diz: "{nome} tem outro cadastro na clínica e usa um código só dele(a)". Quem divide código é decidido na hora de emitir. Isso continua valendo porque todo caminho que liga um celular a um paciente emite ou cancela código nesse número e, se depois disso o número alcança mais de um paciente, encerra as sessões que esse número já tinha (`encerrarSessoesDeQuemAlcancaOutros`; sem isso, quem entrou pelo celular de outro responsável com o código compartilhado trocaria para os outros pacientes dele): cadastrar paciente, adicionar responsável, trocar o celular de um responsável (o número antigo perde o acesso antes) e trocar o celular do paciente (cancela códigos pendentes no número novo). Não existe caminho para reativar paciente; se um dia existir, precisa fazer o mesmo. Gerar outro código nunca desconecta quem já entrou (a emissão não mexe em `Session`), e trocar só o nome também não. Responsável novo ou celular de responsável trocado gera um código novo dos responsáveis, que vale para todos (quem tem outro cadastro recebe um código só dele, novo também); remover responsável não gera. O código anterior deixa de valer só para quem ainda não entrou. Código é por celular: quem é responsável em mais de uma ficha (ou paciente numa e responsável noutra) usa o último código emitido para aquele número, e `pacientesDoTelefone` lista todos os pacientes dele na entrada.
- **Busca sem acento.** A busca de pacientes (e o filtro enquanto se digita em `/admin/pacientes`) ignora acento e maiúsculas com `unaccent` no Postgres: "joao" acha "João". A extensão é criada pela migration (`CREATE EXTENSION IF NOT EXISTS unaccent`); o banco do deploy precisa permitir isso. Não guardamos cópia do nome sem acento (LGPD). A busca devolve no máximo 1000 ids (`LIMITE_DA_BUSCA`, em `cadastro.ts`).
- **"Nova consulta" escolhe o paciente por nome.** O combobox (`EscolherPaciente`) recebe até 1000 pacientes (`pacientesParaAgendar`, com o mesmo `LIMITE_DA_BUSCA`), filtra no navegador sem acento e mostra no máximo 50 sugestões. Passando de 1000 pacientes ativos, a lista é cortada: aí é preciso trocar por busca no servidor com debounce e `LIMIT` (não implementado).
- **Carregando e medição.** Há esqueleto de "Carregando…" (`loading.tsx`) no admin e em cada rota do menu do paciente (`inicio`, `consultas`, `historico`, `falar`; não em `/entrar`, para a entrada seguir funcionando sem JavaScript). Com JavaScript totalmente desligado, as páginas do admin mostram só o esqueleto, porque a troca do React depende de scripts na página; o e2e da equipe sem JS só confere a URL. O React segura por 300 ms a troca do esqueleto pelo conteúdo, então páginas que respondem em menos que isso levam cerca de 300 ms até o título. Para medir os tempos de troca de página: `pnpm build && pnpm start` (seed com `SEED_DEMO="true"`) e, em outro terminal, `pnpm exec tsx scripts/medir-navegacao.ts` (`MEDIR_URL` e `MEDIR_TELEFONE` opcionais). Efeitos: cada execução emite um código novo para `MEDIR_TELEFONE` no banco do `.env`, e o login da equipe de cada execução conta no limite de tentativas do login da equipe (algumas execuções seguidas travam o login local da equipe por um tempo).
- **Avaliação da consulta.** Depois que a consulta termina (e não foi falta nem cancelada), o Início mostra "Como foi sua consulta?" com nota de 1 a 5 estrelas, um toque e sem JavaScript, e "Quer contar mais?" também envia sem JavaScript (as rotas `/inicio/avaliar/[id]` ficam no grupo `(paciente)/inicio/` fora de `(com-carregamento)/`, onde estão as demais páginas do Início, para escapar do `loading.tsx`; as URLs não mudam). Cada pessoa avalia uma vez por consulta: o paciente e cada responsável, separadamente. Ninguém recebe mais de um pedido por semana para o mesmo paciente, e consulta com mais de 7 dias não pede avaliação. O nome só aparece na recepção (`/admin/avaliacoes`) para quem marcou "Quero que a clínica me ligue"; o resto aparece como "Paciente" ou "Responsável". O CSV (`/admin/avaliacoes/exportar`) vai sem nomes nem telefones e com proteção contra fórmula. O texto do comentário é apagado em 12 meses (no cron) e as avaliações entram no exportar, anonimizar e excluir da LGPD. **Limitação aceita: a avaliação é da consulta, não do estagiário**, porque o app não registra quem atendeu (decisão de 2026-11-27).
- **Celular não é único.** Um casal pode dividir o número; depois do código aparece "Quem é você?".
- **Resposta igual para número desconhecido.** A tela de entrada nunca revela se um celular é de paciente.
- **Sessão própria.** Token aleatório guardado só como hash; encerrar sessão é apagar a linha.
- **Sessão do paciente: 180 dias sem abrir o aplicativo.** Cada uso renova o prazo (no máximo uma gravação a cada 24 horas, por isso "N dias sem abrir" vale, na prática, entre N−1 e N dias). O número fica em Configurações. Quem passa do prazo precisa de um novo código da recepção. O cookie é gravado uma vez, no login, com validade fixa de 400 dias; quem decide se a sessão vale é o banco. A equipe continua com 8 horas fixas. Teste a entrada num iPhone real seguindo o roteiro da recepção (veja "Entrada do paciente").
- **Sem profissionais, salas nem limite por horário.** A recepção sabe a lotação e opera tudo. O paciente vê o dia, a hora e "Venha à recepção da Fisioterapia", com a orientação de "Como chegar à recepção" das Configurações. Uma restrição de exclusão no Postgres impede o mesmo paciente em dois horários que se sobrepõem, e as gravações na agenda passam por uma trava única (`travarAgenda`).
- **Suspender atendimento.** Na agenda, "Suspender atendimento" fecha um intervalo de um dia (ou o dia todo). A confirmação, em página própria, lista o que será cancelado; confirmar cancela as consultas que encostam no intervalo e ainda não começaram (as que já começaram ficam como estão), manda **um** aviso por paciente (nunca o aviso comum de cancelamento junto) e bloqueia novas consultas, remarcações e séries no intervalo. Uma série que passa por um dia suspenso pula esse dia, e o aviso ao paciente diz qual ("…, menos 2 de dezembro"); só é recusada se todas as datas caírem na suspensão. "Reabrir" libera a agenda, mas não restaura as consultas nem avisa ninguém. A tela de avisos separa os pacientes em "Precisa ligar", "Enviando…", "Enviado, ainda não visto", "Ciente", "Avisado por telefone" e "Não enviado", com os telefones (responsáveis primeiro) e o botão "Já liguei". "Enviado" só quer dizer que o serviço de push aceitou o aviso; "Ciente" aparece quando o paciente abre o Início e vê o recado da consulta cancelada. Sem atualização automática: use "Atualizar". Vários dias seguidos (recesso) ainda exigem uma suspensão por dia.
- **Lembrete nunca sai duas vezes.** Cada lembrete tem uma chave única; o job reserva a linha antes de enviar.
- **Mensagem curta e sem link.** Uma frase só, com o nome da clínica no título e só primeiro nome, dia e horário. O aviso de que a clínica nunca pede dinheiro, Pix ou senhas fica fixo no aplicativo.
- **"Não vou poder ir" não cancela.** Destaca a consulta no painel e a recepção decide.
- **"Sair" não desliga os lembretes.** O aparelho continua recebendo até a recepção usar "Encerrar sessões" (celular próprio do paciente) ou "Encerrar sessões deste responsável", que também removem os aparelhos daquele número.
- **Service worker sem cache.** Nenhuma página com dados de paciente fica guardada no aparelho.
- **Fuso fixo** `America/Sao_Paulo`; o banco guarda em UTC.
