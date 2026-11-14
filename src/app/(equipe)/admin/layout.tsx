import { CascaEquipe } from "@/components/CascaEquipe";
import { requireStaff } from "@/features/auth/http";
import { buscarUsuario } from "@/features/equipe/cadastro";

export default async function LayoutAdmin({ children }: LayoutProps<"/admin">) {
  const session = await requireStaff(["ADMIN"]);
  const usuario = await buscarUsuario(session.userId);

  return (
    <CascaEquipe perfil="ADMIN" nome={usuario?.name ?? ""}>
      {children}
    </CascaEquipe>
  );
}
