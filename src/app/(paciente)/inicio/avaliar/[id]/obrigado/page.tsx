import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BotaoLink } from "@/components/Botao";
import { CascaPaciente } from "@/components/CascaPaciente";
import { requirePatient } from "@/features/auth/http";
import { respostaDaPessoa } from "@/features/avaliacoes/avaliacoes";
import { idDaRota } from "../../contexto";

export const metadata: Metadata = { title: "Obrigado" };

export default async function PaginaObrigado({ params }: PageProps<"/inicio/avaliar/[id]/obrigado">) {
  const session = await requirePatient();
  const resposta = await respostaDaPessoa(session, await idDaRota(params));
  if (!resposta) redirect("/inicio");

  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">Obrigado!</h1>
      <p className="text-xl">A clínica vai ler o que você respondeu.</p>
      {resposta.wantsContact ? <p className="text-xl font-bold">A recepção vai ligar para você.</p> : null}
      <BotaoLink href="/inicio">Voltar para o início</BotaoLink>
      <BotaoLink href="/historico" variante="secundario">
        Ver histórico
      </BotaoLink>
    </CascaPaciente>
  );
}
