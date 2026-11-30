import type { NextRequest } from "next/server";
import { requireStaff } from "@/features/auth/http";
import { exportarAvaliacoes } from "@/features/avaliacoes/recepcao";
import { lerPeriodoDasAvaliacoes } from "@/features/avaliacoes/regras";

/** Planilha anônima das avaliações do período, para a coordenação. Só o admin; fica na auditoria. */
export async function GET(request: NextRequest): Promise<Response> {
  const session = await requireStaff(["ADMIN"]);
  const { searchParams } = request.nextUrl;
  const periodo = lerPeriodoDasAvaliacoes(
    searchParams.get("desde") ?? undefined,
    searchParams.get("ate") ?? undefined,
    new Date(),
  );

  const exportado = await exportarAvaliacoes(session, periodo);
  if (!exportado.ok) {
    return Response.json({ erro: "sem permissão" }, { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  return new Response(exportado.value, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="avaliacoes-${periodo.desde}-a-${periodo.ate}.csv"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
