# Publicar numa VM da Oracle Cloud

O SimpleFisio roda com Docker Compose na mesma VM do Fluxo e usa o Caddy dele para o HTTPS:

```text
internet ─► Caddy do Fluxo (80/443) ─┬─► app do Fluxo
                                     └─► simplefisio:3000 ─► Postgres do SimpleFisio
```

| Serviço | O que faz |
| --- | --- |
| `simplefisio-db` | Postgres 17. Sem porta aberta para fora. |
| `simplefisio` | O app. Aplica as migrations pendentes ao subir. É o único serviço que entra na rede do Fluxo. |
| `cron` | Chama a rota de lembretes a cada 10 minutos. |
| `backup` | Um dump do banco por dia em `deploy/oracle/backups/`. |
| `caddy` | Desligado nesta VM. Só para uma VM sem outro proxy ([no fim](#vm-só-do-simplefisio)). |

Os comandos são na VM, por SSH, salvo quando dito.

## 1. Conferir a VM

```bash
uname -m && free -h                  # aarch64 com ~24 GB (A1.Flex) ou x86_64 com 1 GB (E2.1.Micro)
docker network ls | grep fluxo       # nome da rede do Fluxo, provavelmente fluxo_fluxo
```

**Na E2.1.Micro (1 GB):** o build do Next não cabe na memória. Crie swap antes:

```bash
sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

As portas 80 e 443 já estão abertas por causa do Fluxo.

## 2. Registrar o subdomínio no DuckDNS

Em [duckdns.org](https://www.duckdns.org), com a mesma conta do Fluxo, crie um subdomínio (ex.: `fisio`) e coloque o mesmo IP do `fluxo.duckdns.org`. Confira:

```bash
dig +short fisio.duckdns.org   # o IP da VM
```

## 3. Baixar o código

O repositório é privado: use um [token de acesso do GitHub](https://github.com/settings/personal-access-tokens) com leitura de conteúdo no lugar da senha.

```bash
git clone https://github.com/Italoneri/SimpleFisio.git ~/simplefisio
cd ~/simplefisio/deploy/oracle
```

Enquanto o deploy não estiver na `main`, clone a branch dele: `git clone -b chore/oracle-deploy ...`.

## 4. Preencher o `.env`

```bash
cp .env.example .env
openssl rand -hex 24      # POSTGRES_PASSWORD
openssl rand -base64 48   # rode três vezes: SESSION_SECRET, OTP_PEPPER, CRON_SECRET
docker run --rm node:24-alpine npx -y web-push generate-vapid-keys   # VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY
nano .env
```

- `SITE_ADDRESS`: o subdomínio do passo 2.
- `FLUXO_NETWORK`: o nome que apareceu no passo 1.
- `COMPOSE_FILE` e `COMPOSE_PROFILES`: deixe como estão. Eles juntam `compose.fluxo.yml` e mantêm o Caddy deste compose desligado.
- `SEED_ADMIN_EMAIL` e `SEED_ADMIN_PASSWORD` (mínimo de 10 caracteres): login do primeiro admin.
- `SEED_DEMO=true` cria dados fictícios para a apresentação.

## 5. Subir

```bash
docker compose up -d --build             # o primeiro build leva alguns minutos
docker compose ps                        # app "healthy" antes do próximo passo
docker compose run --rm simplefisio pnpm db:seed # cria configurações e o admin (pode rodar de novo sem duplicar)
curl -sI http://127.0.0.1:3100/entrar    # 200: o app responde dentro da VM
```

## 6. Ligar no Caddy do Fluxo

No `docker/Caddyfile` do Fluxo, acrescente o bloco abaixo (o branch `chore/simplefisio-proxy` do Fluxo já traz essa mudança):

```caddyfile
fisio.duckdns.org {
	encode zstd gzip
	reverse_proxy simplefisio:3000
}
```

Depois, na pasta do Fluxo:

```bash
fluxo restart caddy
fluxo logs caddy | grep -i "certificate obtained"   # certificado do fisio.duckdns.org
curl -I https://fisio.duckdns.org/entrar
```

Abra `https://fisio.duckdns.org/equipe/entrar` e entre com o admin. O paciente entra em `/entrar` com o código que o admin gera em `/admin/pacientes` (não existe SMS: a recepção entrega o código em mãos, seguindo o roteiro que aparece na tela).

O Caddy do Fluxo grava o IP de quem acessa em `X-Forwarded-For`, e o app lê esse IP com `TRUSTED_PROXY_HOPS=1` para limitar tentativas de login.

## Atualizar para uma versão nova

```bash
cd ~/simplefisio && git pull && cd deploy/oracle
docker compose up -d --build   # migrations novas são aplicadas na subida
```

O Caddy do Fluxo não precisa reiniciar: o nome `simplefisio` continua o mesmo.

## Backups

O serviço `backup` grava um arquivo por dia em `deploy/oracle/backups/` e apaga os mais velhos que `BACKUP_KEEP_DAYS`. Esses arquivos ficam no mesmo disco do banco: copie de vez em quando para fora da VM. Do seu computador:

```bash
scp ubuntu@<IP>:~/simplefisio/deploy/oracle/backups/*.sql.gz .
```

Para restaurar um backup num banco vazio:

```bash
gunzip -c backups/simplefisio-AAAA-MM-DD.sql.gz | docker compose exec -T simplefisio-db psql -U simplefisio -d simplefisio
```

## Logs e problemas

```bash
docker compose logs -f simplefisio  # erros do app, inclusive variável de ambiente faltando
docker compose logs cron       # chamadas de lembrete (status 200 = ok)
fluxo logs -f caddy            # certificado e proxy
```

- **`network fluxo_fluxo declared as external, but could not be found`:** o `FLUXO_NETWORK` do `.env` não bate com `docker network ls`, ou o Fluxo não está de pé.
- **`502` no `fisio.duckdns.org`:** o app do SimpleFisio está parado ou fora da rede do Fluxo. Confira com `docker compose ps` e `docker network inspect <rede> | grep simplefisio`.
- **Caddy não consegue o certificado:** o subdomínio ainda não aponta para o IP (`dig +short`).
- **`Variáveis de ambiente ausentes ou inválidas`:** algum segredo vazio ou curto no `.env`.
- **Build morre com `Killed`:** falta memória; crie o swap do passo 1.

## Antes de entregar à clínica

Se a apresentação usou `SEED_DEMO=true`, comece de um banco limpo. **Isto apaga todos os dados do banco:**

```bash
docker compose down
docker volume rm simplefisio_db-data
# no .env: SEED_DEMO=false e uma SEED_ADMIN_PASSWORD nova
docker compose up -d
docker compose run --rm simplefisio pnpm db:seed
```

## VM só do SimpleFisio

Numa VM sem o Fluxo, o Caddy deste compose cuida do HTTPS:

1. No `.env`, apague `COMPOSE_FILE` e `FLUXO_NETWORK` e use `COMPOSE_PROFILES=https`.
2. Abra as portas 80 e 443 no console da Oracle (Security List da VCN, TCP de `0.0.0.0/0`) e no firewall do Ubuntu:
   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```
3. Siga os passos 2 a 5. O certificado sai sozinho: `docker compose logs caddy`.
