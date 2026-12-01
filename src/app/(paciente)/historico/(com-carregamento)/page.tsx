import type { Metadata } from "next";
import { BotaoLink } from "@/components/Botao";
import { CascaPaciente } from "@/components/CascaPaciente";
import { historico } from "@/features/agenda/consultas";
import { statusNoHistorico } from "@/features/agenda/rotulos";
import { requirePatient } from "@/features/auth/http";
import { avaliacoesNoHistorico, type AvaliacaoNoHistorico } from "@/features/avaliacoes/avaliacoes";
import { rotuloDaNota } from "@/features/avaliacoes/regras";
import { formatDataPorExtenso } from "@/lib/datas";

export const metadata: Metadata = { title: "Histórico" };

type Consulta = Awaited<ReturnType<typeof historico>>[number];

function LinhaDaAvaliacao({ consultaId, linha }: { consultaId: string; linha: AvaliacaoNoHistorico | undefined }) {
  if (linha?.avaliacao) {
    const { nota } = linha.avaliacao;
    return (
      <>
        <p className="mt-1 text-lg">{nota === null ? "Você preferiu não avaliar." : `Sua avaliação: ${rotuloDaNota(nota)}`}</p>
        <BotaoLink href={`/historico/${consultaId}`} variante="secundario" className="mt-3">
          Ver minha avaliação
        </BotaoLink>
      </>
    );
  }
  if (!linha?.podeAvaliar) return null;
  return (
    <BotaoLink href={`/inicio/avaliar/${consultaId}`} variante="secundario" className="mt-3">
      Avaliar esta consulta
    </BotaoLink>
  );
}

/** Cada consulta é um cartão próprio: as próximas ações do Histórico entram aqui. */
function CartaoDaConsulta({ consulta, avaliacao }: { consulta: Consulta; avaliacao: AvaliacaoNoHistorico | undefined }) {
  return (
    <li className="rounded-2xl border-2 border-borda bg-superficie p-4">
      <p className="text-xl leading-snug font-bold">{formatDataPorExtenso(consulta.startsAt)}</p>
      <p className="mt-1 text-lg">
        Situação: <strong>{statusNoHistorico(consulta.status)}</strong>
      </p>
      <LinhaDaAvaliacao consultaId={consulta.id} linha={avaliacao} />
    </li>
  );
}

/** RF03: lista de consultas passadas. Não é prontuário: só data, horário, situação e a avaliação de quem entrou. */
export default async function PaginaHistorico() {
  const session = await requirePatient();
  const consultas = await historico(session.patientId);
  const avaliacoes = await avaliacoesNoHistorico(session, consultas);

  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">Histórico</h1>
      <p className="text-lg">Suas consultas que já passaram, da mais recente para a mais antiga.</p>

      {consultas.length === 0 ? (
        <p className="text-2xl font-bold">Você ainda não tem consultas passadas.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {consultas.map((consulta) => (
            <CartaoDaConsulta key={consulta.id} consulta={consulta} avaliacao={avaliacoes.get(consulta.id)} />
          ))}
        </ul>
      )}
    </CascaPaciente>
  );
}
