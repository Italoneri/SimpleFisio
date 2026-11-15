import { defineConfig, devices } from "@playwright/test";

const PORTA = 3211;

// Os testes de ponta a ponta usam o banco de testes (.env.test) e um servidor próprio.
// O código de entrada é lido do arquivo gravado pelo FileSmsProvider (SMS_PROVIDER=arquivo).
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // Um erro de build derruba todos os testes; parar cedo evita esperar o tempo limite de cada um.
  maxFailures: 5,
  reporter: [["list"]],
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${PORTA}`,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
  },
  projects: [
    {
      // Celular Android simples: 360px de largura (RNF02).
      name: "celular-360",
      use: { ...devices["Pixel 5"], viewport: { width: 360, height: 740 } },
    },
  ],
  webServer: {
    command: `dotenv run -q -f .env.test -- next dev -p ${PORTA}`,
    url: `http://localhost:${PORTA}/equipe/entrar`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      NEXT_DIST_DIR: ".next-e2e",
      SMS_PROVIDER: "arquivo",
      SMS_FILE_PATH: ".e2e/sms.json",
      // Chave pública só de teste, para a tela de lembretes mostrar o botão de ativar.
      VAPID_PUBLIC_KEY: "BOPOwvm3jbuia7fCuw2WOOKZe5gitSpx_PMH2Bob-Uky-lG9vls2e0Cpz3bS0-VGHU9RHlAw79yCwTliQQYpODA",
    },
  },
});
