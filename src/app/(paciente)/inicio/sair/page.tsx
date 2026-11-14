import type { Metadata } from "next";
import { Botao, BotaoLink } from "@/components/Botao";
import { CascaPaciente } from "@/components/CascaPaciente";
import { sair } from "@/features/auth/actions";
import { requirePatient } from "@/features/auth/http";

export const metadata: Metadata = { title: "Sair" };

export default async function PaginaSair() {
  await requirePatient();

  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">Sair do aplicativo?</h1>
      <p className="text-lg">
        Para entrar de novo, você vai precisar receber um novo código por mensagem no seu celular.
      </p>
      <BotaoLink href="/inicio">Continuar conectado</BotaoLink>
      <form action={sair}>
        <Botao variante="secundario">Sim, sair</Botao>
      </form>
    </CascaPaciente>
  );
}
