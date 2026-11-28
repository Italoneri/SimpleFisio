import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CascaPublica } from "@/components/CascaPublica";
import { BotaoLigar } from "@/components/ContatosDaClinica";
import { getSession, inicioDaSessao } from "@/features/auth/http";
import { FormularioTelefone } from "./FormularioTelefone";

export const metadata: Metadata = { title: "Entrar" };

export default async function PaginaEntrar() {
  const session = await getSession();
  if (session) redirect(inicioDaSessao(session));

  return (
    <CascaPublica>
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold">Entrar</h1>
        <p className="text-lg">
          Digite o número do seu celular. Para entrar, você precisa de um código que a recepção da clínica entrega
          para você.
        </p>
      </div>

      <FormularioTelefone />

      <div className="flex flex-col gap-3">
        <p className="text-lg">Ainda não tem o código? Ligue para a clínica.</p>
        <BotaoLigar variante="secundario" />
      </div>

      <nav aria-label="Outras opções" className="flex flex-col gap-4 text-lg">
        <Link href="/e-a-clinica" className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
          Como saber se é mesmo a clínica?
        </Link>
        <Link href="/privacidade" className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
          Quais dados a clínica guarda?
        </Link>
        <Link href="/equipe/entrar" className="text-texto-suave underline inline-flex min-h-11 items-center">
          Sou da equipe da clínica
        </Link>
      </nav>
    </CascaPublica>
  );
}
