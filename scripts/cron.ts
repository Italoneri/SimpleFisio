// Agendador para ambiente Docker (ou qualquer servidor próprio): chama a rota de cron a cada 10 minutos.
// Na Vercel, use o Vercel Cron ou o workflow do GitHub Actions em vez deste script.
//
// Uso: APP_URL=http://app:3000 CRON_SECRET=... pnpm cron
import "dotenv/config";

const INTERVALO_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 60_000;

const appUrl = process.env.APP_URL ?? "http://localhost:3000";
const segredo = process.env.CRON_SECRET;

if (!segredo) {
  console.error("CRON_SECRET não definido.");
  process.exit(1);
}

async function rodar(): Promise<void> {
  try {
    const resposta = await fetch(`${appUrl}/api/cron/lembretes`, {
      method: "POST",
      headers: { Authorization: `Bearer ${segredo}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    console.log(`${new Date().toISOString()} lembretes: ${resposta.status} ${await resposta.text()}`);
  } catch (erro) {
    // O próximo ciclo tenta de novo; o job é idempotente.
    console.error(`${new Date().toISOString()} lembretes: falha ao chamar o app:`, erro);
  }
}

void rodar();
setInterval(() => void rodar(), INTERVALO_MS);
