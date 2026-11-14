import { redirect } from "next/navigation";
import { getSession, inicioDaSessao, ROTA_ENTRAR_PACIENTE } from "@/features/auth/http";

export default async function PaginaRaiz() {
  const session = await getSession();
  redirect(session ? inicioDaSessao(session) : ROTA_ENTRAR_PACIENTE);
}
