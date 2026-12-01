import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { classesBotao } from "@/components/Botao";
import { CascaPaciente } from "@/components/CascaPaciente";
import { requirePatient } from "@/features/auth/http";
import { darNotaAction } from "@/features/avaliacoes/actions";
import { lerTexto } from "@/features/agenda/periodo";
import { consultaParaNota, consultaParaRefazer } from "@/features/avaliacoes/avaliacoes";
import { NOME_DA_NOTA, NOTAS, type Nota } from "@/features/avaliacoes/regras";
import { formatDiaPorExtenso } from "@/lib/datas";
import { idDaRota, nomeDoPacienteViaResponsavel, tituloDaAvaliacao } from "../contexto";

export const metadata: Metadata = { title: "Avaliar a consulta" };

const ESTRELAS_NO_TOTAL = 5;

function prefixoDaNota(nota: Nota): string {
  return `${nota} ${nota === 1 ? "estrela" : "estrelas"}: `;
}

function Estrelas({ nota }: { nota: Nota }) {
  return <span aria-hidden="true">{"★".repeat(nota) + "☆".repeat(ESTRELAS_NO_TOTAL - nota)}</span>;
}

/** Um formulário comum, sem JavaScript: cada botão envia a própria nota. `?refazer=1` vem do Histórico. */
export default async function PaginaAvaliar({ params, searchParams }: PageProps<"/inicio/avaliar/[id]">) {
  const session = await requirePatient();
  const appointmentId = await idDaRota(params);
  const refazendo = lerTexto((await searchParams).refazer) === "1";
  const consulta = refazendo
    ? await consultaParaRefazer(session, appointmentId)
    : await consultaParaNota(session, appointmentId);
  if (!consulta) redirect(refazendo ? "/historico" : "/inicio");
  const nomeViaResponsavel = await nomeDoPacienteViaResponsavel(session);

  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">{tituloDaAvaliacao(nomeViaResponsavel)}</h1>
      <p className="text-2xl font-bold">{formatDiaPorExtenso(consulta.startsAt)}</p>
      <p className="text-lg">Toque em uma nota.</p>

      <form action={darNotaAction} className="flex flex-col gap-3">
        <input type="hidden" name="id" value={consulta.id} />
        {refazendo ? <input type="hidden" name="refazer" value="sim" /> : null}
        {NOTAS.map((nota) => (
          <button key={nota} type="submit" name="nota" value={nota} className={classesBotao("secundario", "gap-3")}>
            <Estrelas nota={nota} />
            <span>
              <span className="sr-only">{prefixoDaNota(nota)}</span>
              {NOME_DA_NOTA[nota]}
            </span>
          </button>
        ))}
        <button type="submit" name="nota" value="dispensar" className={classesBotao("secundario")}>
          Não quero avaliar
        </button>
      </form>
    </CascaPaciente>
  );
}
