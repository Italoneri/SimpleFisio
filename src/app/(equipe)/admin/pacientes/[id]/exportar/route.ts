import type { NextRequest } from "next/server";
import { requireStaff } from "@/features/auth/http";
import { exportarPaciente } from "@/features/pacientes/lgpd";

/** Baixa tudo o que a clínica guarda sobre o paciente (LGPD), em JSON. Só o admin; fica na auditoria. */
export async function GET(
  _request: NextRequest,
  contexto: RouteContext<"/admin/pacientes/[id]/exportar">,
): Promise<Response> {
  const session = await requireStaff(["ADMIN"]);
  const { id } = await contexto.params;

  const exportado = await exportarPaciente(session, id);
  if (!exportado.ok) {
    return Response.json({ erro: "paciente não encontrado" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  return new Response(JSON.stringify(exportado.value, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="paciente-${encodeURIComponent(id)}.json"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
