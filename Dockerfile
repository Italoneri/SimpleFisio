# Imagem única para o app e para o agendador (veja "Docker" no README).
# Simples de propósito: leva as dependências inteiras, porque o contêiner também
# roda as migrations (prisma) e o agendador (tsx) antes e ao lado do servidor.
FROM node:24-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml prisma.config.ts ./
COPY prisma ./prisma
# Valores só para o build passar pela validação de ambiente; não vão para a imagem final como
# configuração. Os segredos de verdade entram em tempo de execução (--env-file).
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" pnpm install --frozen-lockfile
COPY . .
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" \
    SESSION_SECRET="apenas-para-o-build-apenas-para-o-build" \
    OTP_PEPPER="apenas-para-o-build-apenas-para-o-build" \
    CRON_SECRET="apenas-para-o-build" \
    pnpm build

FROM base AS app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
# Aplica as migrations pendentes e sobe o servidor.
CMD ["sh", "-c", "pnpm db:deploy && pnpm start"]
