# Colocar o SimpleFisio no ar (Vercel + Supabase, sem custo)

Roteiro para publicar o app com contas da clínica, sem gastar nada. Leva cerca de 1 hora na primeira vez.

| Serviço | Para que serve | Plano |
| --- | --- | --- |
| Gmail da clínica | Dono de todas as contas abaixo | grátis |
| GitHub | Guarda o código | grátis, repositório público |
| Supabase | Banco de dados (Postgres), em São Paulo | Free |
| Vercel | Roda o app, com HTTPS | Hobby |
| cron-job.org | Chama a rota dos lembretes a cada 10 minutos | grátis |

**Quem faz o quê.** Os passos marcados **[clínica]** são de alguém da clínica, porque as contas ficam no nome dela. Os marcados **[dev]** são de quem mantém o código. Os segredos e a senha do banco nunca vão para o git nem para mensagens de WhatsApp: guarde num gerenciador de senhas da clínica.

> **Por que o repositório fica público.** No plano Hobby da Vercel, com repositório privado, só os commits do dono da conta são publicados. Os commits do dev seriam bloqueados com "Git author must have access". Com o repositório público essa trava não existe. O código não tem segredo nenhum (o `.env` nunca foi commitado), mas **os e-mails dos autores dos commits ficam visíveis**. Quem não quiser expor o e-mail pode usar o endereço `noreply` do GitHub (Settings → Emails) nos próximos commits.

## 1. Gmail e GitHub da clínica [clínica]

1. Crie um Gmail só para o sistema, por exemplo `fisio.ucb.sistema@gmail.com`. Ative a verificação em duas etapas.
2. Crie uma conta no [GitHub](https://github.com/signup) com esse Gmail. Ative a verificação em duas etapas (Settings → Password and authentication).
3. Passe o nome de usuário do GitHub para o dev.

## 2. Levar o repositório para a conta da clínica [dev, depois clínica]

1. **[dev]** No GitHub, abra o repositório → Settings → General → Danger Zone → **Transfer ownership** e informe o usuário da clínica.
2. **[clínica]** Aceite a transferência pelo e-mail que o GitHub manda.
3. **[clínica]** No repositório, Settings → Collaborators → **Add people**: adicione o dev, se ele ainda não aparecer lá.
4. **[clínica]** Settings → General → Danger Zone → **Change visibility** → Public.
5. **[dev]** No computador, aponte o git para o endereço novo:

   ```bash
   git remote set-url origin https://github.com/<usuario-da-clinica>/SimpleFisio.git
   ```

## 3. Banco de dados no Supabase [clínica]

1. Entre no [Supabase](https://supabase.com/dashboard) com a conta do GitHub da clínica.
2. **New project**:
   - Name: `simplefisio`
   - Database Password: clique em **Generate a password** e guarde no gerenciador de senhas.
   - Region: **South America (São Paulo)**. Os dados de saúde ficam no Brasil.
3. Espere o projeto ficar pronto (uns 2 minutos).
4. Clique em **Connect** (no topo). Na seção de pooler, copie os dois endereços e troque `[YOUR-PASSWORD]` pela senha do passo 2:
   - **Transaction pooler** (porta `6543`): é o que o app usa na Vercel.
   - **Session pooler** (porta `5432`): é o que o dev usa para criar as tabelas.
5. No fim de **cada** endereço, acrescente:

   ```text
   ?uselibpqcompat=true&sslmode=require
   ```

   Sem isso, a conexão falha com `self-signed certificate in certificate chain`, ou vai sem criptografia.
6. Em Project Settings → Database → SSL Configuration, ligue **Enforce SSL on incoming connections**.
7. Passe os dois endereços ao dev pelo gerenciador de senhas.

> O Supabase Free pausa o projeto depois de 7 dias sem uso. O agendador do passo 7 consulta o banco a cada 10 minutos, então isso não acontece enquanto ele estiver ligado.

## 4. Gerar os segredos [dev]

No computador do dev:

```bash
openssl rand -base64 48     # SESSION_SECRET
openssl rand -base64 48     # OTP_PEPPER
openssl rand -base64 48     # CRON_SECRET
pnpm dlx web-push generate-vapid-keys    # VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY
```

Guarde tudo no gerenciador de senhas da clínica. **Esses valores não mudam depois de publicados:** trocar o `OTP_PEPPER` invalida os códigos de entrada pendentes, trocar as chaves VAPID desliga os lembretes de todos os celulares, e trocar o `CRON_SECRET` exige trocar também no agendador.

## 5. Criar as tabelas e o primeiro admin [dev]

1. Crie o arquivo `.env.producao` na raiz do projeto. O `.gitignore` já ignora `.env*`, então ele não vai para o git:

   ```bash
   DATABASE_URL="<Session pooler, porta 5432, com ?uselibpqcompat=true&sslmode=require>"
   SEED_ADMIN_EMAIL="<e-mail de quem vai usar a recepção>"
   SEED_ADMIN_PASSWORD="<senha com 10 caracteres ou mais>"
   SEED_DEMO="false"
   ```

2. Rode:

   ```bash
   pnpm exec dotenv run -q -f .env.producao -- prisma migrate deploy
   pnpm exec dotenv run -q -f .env.producao -- prisma db seed
   ```

   O primeiro cria as tabelas (e as extensões `btree_gist` e `unaccent`). O segundo cria as configurações da clínica e o admin. Com `SEED_DEMO="false"` não entra nenhum paciente fictício.

3. Entregue o e-mail e a senha do admin à recepção. Depois do primeiro acesso, a recepção cria as outras contas em Equipe.

## 6. Publicar na Vercel [clínica]

1. Entre na [Vercel](https://vercel.com/signup) com **Continue with GitHub**, usando a conta da clínica. Escolha o plano **Hobby**.
2. **Add New → Project** → importe o repositório `SimpleFisio`. A Vercel detecta Next.js e pnpm sozinha; não mude os comandos de build.
3. Antes de clicar em Deploy, abra **Environment Variables** e cadastre (marque só o ambiente **Production**):

   | Variável | Valor |
   | --- | --- |
   | `DATABASE_URL` | Transaction pooler (porta `6543`) com `?uselibpqcompat=true&sslmode=require` |
   | `SESSION_SECRET` | do passo 4 |
   | `OTP_PEPPER` | do passo 4 |
   | `CRON_SECRET` | do passo 4 |
   | `TRUSTED_PROXY_HOPS` | `1` |
   | `NOTIFICATION_CHANNEL` | `webpush` |
   | `VAPID_PUBLIC_KEY` | do passo 4 |
   | `VAPID_PRIVATE_KEY` | do passo 4 |
   | `VAPID_SUBJECT` | `mailto:` + o Gmail da clínica |

   Não cadastre `SEED_*` na Vercel: o seed roda só no computador do dev.

4. Clique em **Deploy**. No fim aparece o endereço, algo como `https://simplefisio.vercel.app`.
5. Em Settings → Functions → **Function Region**, escolha **São Paulo (gru1)**, perto do banco. Depois, em Deployments, use **Redeploy** no último deploy para valer.
6. Em Settings → Git → **Ignored Build Step**, escolha **Run my Bash script** e cole:

   ```bash
   if [ "$VERCEL_GIT_COMMIT_REF" = "main" ]; then exit 1; else exit 0; fi
   ```

   Assim só a branch `main` publica. As outras branches não geram versões de teste apontando para o banco de verdade.

## 7. Agendador dos lembretes [clínica]

O plano Hobby da Vercel só roda tarefa agendada uma vez por dia, e os lembretes precisam de uma chamada a cada 10 minutos.

**Principal: cron-job.org**

1. Crie uma conta em [cron-job.org](https://cron-job.org) com o Gmail da clínica.
2. **Create cronjob**:
   - URL: `https://<endereço-da-vercel>/api/cron/lembretes`
   - Execution schedule: **Every 10 minutes**
   - Em **Advanced**: Request method **POST**, e um header `Authorization` com o valor `Bearer <CRON_SECRET>` (a palavra `Bearer`, um espaço e o segredo).
   - Ligue o aviso por e-mail quando a execução falhar.
3. Clique em **Test run**: a resposta deve ser `200`.

**Reserva: GitHub Actions**

O `.github/workflows/lembretes.yml` já está pronto. No repositório, Settings → Secrets and variables → Actions → **New repository secret**:

- `APP_URL`: `https://<endereço-da-vercel>` (sem barra no fim)
- `CRON_SECRET`: o mesmo do passo 4

Os dois agendadores podem rodar juntos: chamar a rota duas vezes não duplica lembrete. O do GitHub atrasa às vezes, e o GitHub o desliga sozinho depois de 60 dias sem commit no repositório. Por isso ele é só a reserva.

## 8. Conferir antes de avisar os pacientes [clínica + dev]

- [ ] `https://<endereço>/equipe/entrar` abre e o admin entra.
- [ ] Cadastre um paciente de teste com um celular da equipe e gere o código.
- [ ] No celular, siga o roteiro da recepção: instalar na tela inicial, abrir pelo ícone, digitar o celular e o código.
- [ ] Em Início, ative **Lembretes no celular**.
- [ ] Marque uma consulta para esse paciente: a notificação de "consulta marcada" chega.
- [ ] No cron-job.org, a execução mais recente aparece com `200`.
- [ ] Em Admin → Lembretes, nada aparece como "Falhou".
- [ ] Apague o paciente de teste pelas ferramentas de LGPD da ficha dele.

## Dia a dia

**Atualizar o app.** Junte as mudanças na `main`; a Vercel publica sozinha em 1 a 2 minutos. Se a mudança trouxer migration nova (pasta `prisma/migrations`), o dev roda **antes** do merge:

```bash
pnpm exec dotenv run -q -f .env.producao -- prisma migrate deploy
```

**Backup.** O Supabase Free não faz backup automático. Uma vez por semana, o dev roda (precisa de Docker):

```bash
docker run --rm postgres:17 pg_dump "<Session pooler>" > simplefisio-AAAA-MM-DD.sql
```

O arquivo tem dados de pacientes: guarde num lugar com acesso restrito da clínica, nunca no git nem em pasta compartilhada aberta.

## Problemas comuns

| Sintoma | Causa provável |
| --- | --- |
| Build falha com erro de variável de ambiente | Falta alguma variável da tabela do passo 6, ou ela não está marcada para Production. |
| `self-signed certificate in certificate chain` | Faltou `?uselibpqcompat=true&sslmode=require` no `DATABASE_URL`. |
| Deploy bloqueado com "Git author must have access" | O repositório voltou a ser privado. |
| Lembretes param de sair | Veja o cron-job.org (o `CRON_SECRET` bate com o da Vercel?) e Admin → Lembretes. |
| App fora do ar com erro de banco | Projeto pausado no Supabase: abra o painel e clique em **Restore**. |
