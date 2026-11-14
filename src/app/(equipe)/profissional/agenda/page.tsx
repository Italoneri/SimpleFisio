import { Botao } from "@/components/Botao";
import { sair } from "@/features/auth/actions";
import { requireStaff } from "@/features/auth/http";

// Provisória: a agenda entra na etapa 3.
export default async function PaginaAgenda() {
  await requireStaff(["PROFISSIONAL"]);

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 py-8">
      <h1 className="text-3xl font-bold">Agenda</h1>
      <form action={sair}>
        <Botao variante="secundario">Sair</Botao>
      </form>
    </main>
  );
}
