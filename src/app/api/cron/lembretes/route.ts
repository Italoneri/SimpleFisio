import { createHash, timingSafeEqual } from "node:crypto";
import { executarJob } from "@/features/lembretes/job";
import { env } from "@/lib/env";
import { logger, mensagemDoErro } from "@/lib/logger";

// Agendador dos lembretes (RF02). Deve ser chamado a cada ~10 minutos por um agendador externo:
// Vercel Cron, GitHub Actions (.github/workflows/lembretes.yml) ou scripts/cron.ts no Docker.
// Protegido por segredo: `Authorization: Bearer <CRON_SECRET>`.

const SEM_CACHE = { "Cache-Control": "no-store" };

const digest = (valor: string): Buffer => createHash("sha256").update(valor).digest();

/** Compara em tempo constante, para o segredo não vazar pelo tempo de resposta. */
function autorizado(request: Request): boolean {
  const recebido = request.headers.get("authorization") ?? "";
  return timingSafeEqual(digest(recebido), digest(`Bearer ${env.CRON_SECRET}`));
}

async function rodar(request: Request): Promise<Response> {
  if (!autorizado(request)) {
    return Response.json({ erro: "não autorizado" }, { status: 401, headers: SEM_CACHE });
  }
  try {
    return Response.json(await executarJob(), { headers: SEM_CACHE });
  } catch (erro) {
    logger.error("lembretes.cron", { erro: mensagemDoErro(erro) });
    return Response.json({ erro: "falha ao rodar o job" }, { status: 500, headers: SEM_CACHE });
  }
}

export const GET = rodar;
export const POST = rodar;
