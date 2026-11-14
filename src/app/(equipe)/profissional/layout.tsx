import { CascaEquipe } from "@/components/CascaEquipe";
import { requireStaff } from "@/features/auth/http";
import { buscarUsuario } from "@/features/equipe/cadastro";

export default async function LayoutProfissional({ children }: LayoutProps<"/profissional">) {
  const session = await requireStaff(["PROFISSIONAL"]);
  const usuario = await buscarUsuario(session.userId);

  return (
    <CascaEquipe perfil="PROFISSIONAL" nome={usuario?.name ?? ""}>
      {children}
    </CascaEquipe>
  );
}
