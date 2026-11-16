import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession, inicioDaSessao } from "@/features/auth/http";
import { FormularioEquipe } from "./FormularioEquipe";

export const metadata: Metadata = { title: "Entrar — equipe" };

export default async function PaginaEntrarEquipe() {
  const session = await getSession();
  if (session) redirect(inicioDaSessao(session));

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-4 py-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold">Equipe da clínica</h1>
        <p className="text-lg">Entre com o e-mail e a senha fornecidos pela coordenação.</p>
      </div>
      <FormularioEquipe />
      <Link href="/entrar" className="text-lg font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Sou paciente
      </Link>
    </main>
  );
}
