import type { NextRequest } from "next/server";
import { COOKIE_SESSAO, resolveSession } from "@/features/auth/sessao";
import { esquemaDaInscricao, salvarInscricao } from "@/features/lembretes/inscricao";
import { logger } from "@/lib/logger";

// Guarda a inscrição de push do aparelho para todas as pessoas que o celular da sessão alcança
// (tela /notificacoes e reenvio silencioso no Início).
// Rotas respondem com status em vez de redirecionar, por isso a sessão é lida do pedido aqui.

const SEM_CACHE = { "Cache-Control": "no-store" };

const recusar = (status: 400 | 401 | 403, erro: string): Response =>
  Response.json({ erro }, { status, headers: SEM_CACHE });

/** Só aceita pedidos feitos pelas páginas do próprio aplicativo (defesa contra CSRF). */
function veioDoProprioApp(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  const hostDoApp = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host;
  return new URL(origin).host === hostDoApp;
}

async function lerCorpo(request: NextRequest): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    // Corpo que não é JSON cai na validação abaixo e vira 400.
    return null;
  }
}

export async function POST(request: NextRequest): Promise<Response> {
  if (!veioDoProprioApp(request)) return recusar(403, "origem não permitida");

  const session = await resolveSession(request.cookies.get(COOKIE_SESSAO)?.value);
  if (session?.kind !== "PATIENT") return recusar(401, "não autorizado");

  const inscricao = esquemaDaInscricao.safeParse(await lerCorpo(request));
  if (!inscricao.success) return recusar(400, "inscrição inválida");

  const pacientes = await salvarInscricao(session.verifiedPhone, inscricao.data);
  logger.info("push.inscricao", { patientId: session.patientId, pacientes });
  return Response.json({ ok: true }, { headers: SEM_CACHE });
}
