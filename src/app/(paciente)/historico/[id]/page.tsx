import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BotaoLink } from "@/components/Botao";
import { CascaPaciente } from "@/components/CascaPaciente";
import { requirePatient } from "@/features/auth/http";
import { minhaAvaliacao, type MinhaAvaliacao } from "@/features/avaliacoes/avaliacoes";
import { ROTULO_DO_TEMA, rotuloDaNota } from "@/features/avaliacoes/regras";
import { formatDiaPorExtenso } from "@/lib/datas";
import { idDaRota } from "../../inicio/avaliar/contexto";

export const metadata: Metadata = { title: "Sua avaliação" };

function Comentario({ avaliacao }: { avaliacao: MinhaAvaliacao }) {
  if (avaliacao.comentario) return <p className="text-lg whitespace-pre-line">“{avaliacao.comentario}”</p>;
  if (avaliacao.comentarioApagado) return <p className="text-lg">O texto foi apagado depois de 12 meses.</p>;
  return null;
}

function Respostas({ avaliacao }: { avaliacao: MinhaAvaliacao }) {
  if (avaliacao.nota === null) return <p className="text-xl font-bold">Você preferiu não avaliar.</p>;
  return (
    <>
      <p className="text-xl font-bold">{rotuloDaNota(avaliacao.nota)}</p>
      {avaliacao.temas.length > 0 ? (
        <ul className="list-disc pl-6 text-lg">
          {avaliacao.temas.map((tema) => (
            <li key={tema}>{ROTULO_DO_TEMA[tema]}</li>
          ))}
        </ul>
      ) : null}
      <Comentario avaliacao={avaliacao} />
      {avaliacao.querContato ? <p className="text-lg font-bold">Você pediu para a clínica ligar.</p> : null}
    </>
  );
}

/** Só a avaliação de quem entrou; "Enviar de novo" só dentro do prazo, "Excluir" sempre. */
export default async function PaginaMinhaAvaliacao({ params }: PageProps<"/historico/[id]">) {
  const session = await requirePatient();
  const achada = await minhaAvaliacao(session, await idDaRota(params, "/historico"));
  if (!achada?.avaliacao) redirect("/historico");
  const { consulta, avaliacao, podeAvaliar } = achada;

  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">Sua avaliação</h1>
      <p className="text-2xl font-bold">{formatDiaPorExtenso(consulta.startsAt)}</p>
      <Respostas avaliacao={avaliacao} />

      {podeAvaliar ? <BotaoLink href={`/inicio/avaliar/${consulta.id}?refazer=1`}>Enviar de novo</BotaoLink> : null}
      <BotaoLink href={`/historico/${consulta.id}/excluir`} variante="perigo">
        Excluir avaliação
      </BotaoLink>
      <BotaoLink href="/historico" variante="secundario">
        Voltar para o histórico
      </BotaoLink>
    </CascaPaciente>
  );
}
