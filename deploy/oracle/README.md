# Publicar numa VM da Oracle Cloud

Tudo roda com Docker Compose dentro da VM:

| Serviço | O que faz |
| --- | --- |
| `db` | Postgres 17. Sem porta aberta para fora. |
| `app` | O SimpleFisio. Aplica as migrations pendentes ao subir. Ouve só em `127.0.0.1:3100`. |
| `cron` | Chama a rota de lembretes a cada 10 minutos. |
| `caddy` | HTTPS automático nas portas 80 e 443. Opcional (perfil `https`). |
| `backup` | Um dump do banco por dia em `deploy/oracle/backups/`. |

Todos os comandos abaixo são na VM, por SSH, de dentro de `deploy/oracle/`, salvo quando dito.

## 1. Conferir a VM

```bash
uname -m                                         # aarch64 (Ampere A1) ou x86_64
free -h                                          # o build do Next pede uns 3 GB
docker --version && docker compose version       # Docker já instalado?
sudo ss -ltnp '( sport = :80 or sport = :443 )'  # algo já usa as portas 80/443?
```

- **Sem Docker:** `curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker $USER`, depois saia e entre de novo no SSH.
- **Menos de 3 GB de memória (ex.: VM E2.1.Micro):** crie swap antes do build:
  ```bash
  sudo fallocate -l 4G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
  ```
- **Portas 80/443 já ocupadas pelo outro projeto:** siga a seção [Proxy que já existe na VM](#proxy-que-já-existe-na-vm) em vez de ligar o Caddy.

## 2. Abrir as portas 80 e 443

Só se o outro projeto ainda não usa essas portas.

1. **No console da Oracle:** Networking → Virtual Cloud Networks → a VCN da VM → Security Lists (ou o Network Security Group da VM) → Add Ingress Rules: origem `0.0.0.0/0`, TCP, portas `80` e `443`.
2. **No firewall do Ubuntu da Oracle**, que bloqueia tudo por padrão:
   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```

## 3. Baixar o código

O repositório é privado: use um [token de acesso do GitHub](https://github.com/settings/personal-access-tokens) com leitura de conteúdo no lugar da senha.

```bash
git clone https://github.com/Italoneri/SimpleFisio.git ~/simplefisio
cd ~/simplefisio/deploy/oracle
```

## 4. Preencher o `.env`

```bash
cp .env.example .env
openssl rand -hex 24      # POSTGRES_PASSWORD
openssl rand -base64 48   # rode três vezes: SESSION_SECRET, OTP_PEPPER, CRON_SECRET
docker run --rm node:24-alpine npx -y web-push generate-vapid-keys   # VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY
curl -s ifconfig.me       # IP público, para montar o SITE_ADDRESS com sslip.io
nano .env
```

- `SITE_ADDRESS`: com o IP `129.146.10.20`, use `simplefisio.129-146-10-20.sslip.io`. O sslip.io resolve esse nome para o IP, e o Caddy tira o certificado HTTPS para ele. Com domínio próprio, aponte um registro `A` para o IP e use o domínio.
- `SEED_ADMIN_EMAIL` e `SEED_ADMIN_PASSWORD` (mínimo de 10 caracteres): login do primeiro admin.
- `SEED_DEMO=true` cria dados fictícios para a apresentação.

## 5. Subir

```bash
docker compose up -d --build             # o primeiro build leva alguns minutos
docker compose ps                        # app "healthy" antes do próximo passo
docker compose run --rm app pnpm db:seed # cria configurações e o admin (pode rodar de novo sem duplicar)
```

Abra `https://<SITE_ADDRESS>/equipe/entrar` e entre com o admin. O paciente entra em `/entrar` com o código que o admin gera em `/admin/pacientes` (ainda não existe envio de SMS).

## Proxy que já existe na VM

Deixe `COMPOSE_PROFILES=` vazio no `.env`: o Caddy não sobe e o app fica em `127.0.0.1:3100` (mude com `APP_PORT`). No nginx do outro projeto, crie um site para o endereço do SimpleFisio:

```nginx
server {
    server_name fisio.seudominio.com.br;
    location / {
        proxy_pass http://127.0.0.1:3100;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    # certificado: sudo certbot --nginx -d fisio.seudominio.com.br
}
```

Se o proxy do outro projeto for um Caddy: `fisio.seudominio.com.br { reverse_proxy 127.0.0.1:3100 }`.

O HTTPS é obrigatório: em produção o cookie de sessão só vai por HTTPS.

## Atualizar para uma versão nova

```bash
cd ~/simplefisio && git pull && cd deploy/oracle
docker compose up -d --build   # migrations novas são aplicadas na subida
```

## Backups

O serviço `backup` grava um arquivo por dia em `deploy/oracle/backups/` e apaga os mais velhos que `BACKUP_KEEP_DAYS`. Esses arquivos ficam no mesmo disco do banco: copie de vez em quando para fora da VM. Do seu computador:

```bash
scp ubuntu@<IP>:~/simplefisio/deploy/oracle/backups/*.sql.gz .
```

Para restaurar um backup num banco vazio:

```bash
gunzip -c backups/simplefisio-AAAA-MM-DD.sql.gz | docker compose exec -T db psql -U simplefisio -d simplefisio
```

## Logs e problemas

```bash
docker compose logs -f app     # erros do app, inclusive variável de ambiente faltando
docker compose logs caddy      # certificado HTTPS
docker compose logs cron       # chamadas de lembrete (status 200 = ok)
```

- **Caddy não consegue o certificado:** as portas 80 e 443 não estão abertas (passo 2), ou o `SITE_ADDRESS` não aponta para o IP da VM.
- **`Variáveis de ambiente ausentes ou inválidas`:** algum segredo vazio ou curto no `.env`.
- **Build morre sem mensagem clara (`Killed`):** falta memória; crie o swap do passo 1.

## Antes de entregar à clínica

Se a apresentação usou `SEED_DEMO=true`, comece de um banco limpo. **Isto apaga todos os dados do banco:**

```bash
docker compose down
docker volume rm simplefisio_db-data
# no .env: SEED_DEMO=false e uma SEED_ADMIN_PASSWORD nova
docker compose up -d
docker compose run --rm app pnpm db:seed
```
