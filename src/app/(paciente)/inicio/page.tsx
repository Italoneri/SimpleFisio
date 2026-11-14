import { Botao } from "@/components/Botao";
import { CascaPublica } from "@/components/CascaPublica";
import { sair } from "@/features/auth/actions";
import { requirePatient } from "@/features/auth/http";

// Provisória: a tela completa entra na etapa 4.
export default async function PaginaInicio() {
  await requirePatient();

  return (
    <CascaPublica>
      <h1 className="text-3xl font-bold">Início</h1>
      <form action={sair}>
        <Botao variante="secundario">Sair</Botao>
      </form>
    </CascaPublica>
  );
}
