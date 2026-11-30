import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BotaoLink } from "@/components/Botao";
import { CascaPaciente } from "@/components/CascaPaciente";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { responderPresencaAction } from "@/features/agenda/actions";
import { proximaConsulta } from "@/features/agenda/consultas";
import { requirePatient } from "@/features/auth/http";
import { formatDataPorExtenso } from "@/lib/datas";

export const metadata: Metadata = { title: "Não vou poder ir" };

/** Confirmação em tela própria (sem pop-up) antes de avisar a clínica. */
export default async function PaginaNaoVou() {
  const session = await requirePatient();
  const consulta = await proximaConsulta(session.patientId);
  if (!consulta) redirect("/inicio");

  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">Avisar que você não vai poder ir?</h1>
      <p className="text-2xl font-bold">{formatDataPorExtenso(consulta.startsAt)}</p>
      <p className="text-lg">
        A clínica fica sabendo que você não vai. A consulta não é desmarcada sozinha: para marcar outro
        dia, você liga para a clínica.
      </p>

      <FormularioDeAcao
        acao={responderPresencaAction}
        rotuloDoBotao="Sim, não vou poder ir"
        rotuloEnviando="Avisando a clínica…"
      >
        <input type="hidden" name="id" value={consulta.id} />
        <input type="hidden" name="resposta" value="NAO_VAI" />
      </FormularioDeAcao>

      <BotaoLink href="/inicio" variante="secundario">
        Voltar sem avisar
      </BotaoLink>
    </CascaPaciente>
  );
}
