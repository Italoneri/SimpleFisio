import { createHash, timingSafeEqual } from "node:crypto";
import { apagarComentariosAntigos } from "@/features/avaliacoes/avaliacoes";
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

/** A retenção nunca derruba os lembretes: se falhar, só registra e avisa na resposta. */
async function reterComentarios(): Promise<number | null> {
  try {
    return await apagarComentariosAntigos();
  } catch (erro) {
    logger.error("avaliacao.reter", { erro: mensagemDoErro(erro) });
    return null;
  }
}

/** Falha do job vira `null`: a retenção dos comentários roda de qualquer jeito. */
async function rodarLembretes(): Promise<Awaited<ReturnType<typeof executarJob>> | null> {
  try {
    return await executarJob();
  } catch (erro) {
    logger.error("lembretes.cron", { erro: mensagemDoErro(erro) });
    return null;
  }
}

async function rodar(request: Request): Promise<Response> {
  if (!autorizado(request)) {
    return Response.json({ erro: "não autorizado" }, { status: 401, headers: SEM_CACHE });
  }
  const resumo = await rodarLembretes();
  const comentariosApagados = await reterComentarios();
  if (!resumo) return Response.json({ erro: "falha ao rodar o job" }, { status: 500, headers: SEM_CACHE });
  return Response.json({ ...resumo, comentariosApagados }, { headers: SEM_CACHE });
}

export const GET = rodar;
export const POST = rodar;
