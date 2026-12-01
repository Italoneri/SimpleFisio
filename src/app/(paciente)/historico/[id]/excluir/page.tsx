import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Botao, BotaoLink } from "@/components/Botao";
import { CascaPaciente } from "@/components/CascaPaciente";
import { requirePatient } from "@/features/auth/http";
import { excluirAvaliacaoAction } from "@/features/avaliacoes/actions";
import { minhaAvaliacao } from "@/features/avaliacoes/avaliacoes";
import { idDaRota } from "../../../inicio/avaliar/contexto";

export const metadata: Metadata = { title: "Excluir avaliação" };

/** Confirmação numa página própria, sem diálogo do navegador: funciona sem JavaScript. */
export default async function PaginaExcluirAvaliacao({ params }: PageProps<"/historico/[id]/excluir">) {
  const session = await requirePatient();
  const achada = await minhaAvaliacao(session, await idDaRota(params, "/historico"));
  if (!achada?.avaliacao) redirect("/historico");

  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">Excluir sua avaliação?</h1>
      <p className="text-xl">A clínica não vai mais ver o que você respondeu.</p>
      <form action={excluirAvaliacaoAction} className="flex flex-col gap-3">
        <input type="hidden" name="id" value={achada.consulta.id} />
        <Botao variante="perigo">Sim, excluir</Botao>
      </form>
      <BotaoLink href={`/historico/${achada.consulta.id}`} variante="secundario">
        Não, voltar
      </BotaoLink>
    </CascaPaciente>
  );
}
