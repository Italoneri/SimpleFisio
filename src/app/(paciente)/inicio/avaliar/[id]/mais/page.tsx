import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BotaoLink } from "@/components/Botao";
import { CLASSES_CAMPO } from "@/components/Campo";
import { CascaPaciente } from "@/components/CascaPaciente";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requirePatient } from "@/features/auth/http";
import { contarMaisAction } from "@/features/avaliacoes/actions";
import { avaliacaoParaDetalhar } from "@/features/avaliacoes/avaliacoes";
import { LIMITE_DO_COMENTARIO, ROTULO_DO_TEMA, TEMAS, ehNotaBaixa } from "@/features/avaliacoes/regras";
import { idDaRota, nomeDoPacienteViaResponsavel } from "../../contexto";
import { ContadorDeLetras } from "./ContadorDeLetras";

export const metadata: Metadata = { title: "Conte mais" };

const TEXTOS_DA_NOTA = {
  baixa: { titulo: "Sentimos muito pelo que aconteceu.", pergunta: "O que podemos melhorar?" },
  alta: { titulo: "Que bom que você gostou!", pergunta: "O que foi bom?" },
} as const;

const CLASSES_CAIXA = "flex min-h-14 items-center gap-3 rounded-xl border-2 border-borda bg-superficie px-4 py-2 text-lg";

function avisoDeSaude(nomeViaResponsavel: string | null): string {
  return nomeViaResponsavel
    ? `Não escreva informações sobre a saúde de ${nomeViaResponsavel}. Para falar do tratamento, ligue para a clínica.`
    : "Não escreva informações sobre sua saúde. Para falar do seu tratamento, ligue para a clínica.";
}

export default async function PaginaContarMais({ params }: PageProps<"/inicio/avaliar/[id]/mais">) {
  const session = await requirePatient();
  const appointmentId = await idDaRota(params);
  const avaliacao = await avaliacaoParaDetalhar(session, appointmentId);
  if (!avaliacao) redirect("/inicio");
  const nomeViaResponsavel = await nomeDoPacienteViaResponsavel(session);
  const notaBaixa = ehNotaBaixa(avaliacao.nota);
  const textos = TEXTOS_DA_NOTA[notaBaixa ? "baixa" : "alta"];

  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">{textos.titulo}</h1>

      <FormularioDeAcao acao={contarMaisAction} rotuloDoBotao="Enviar" rotuloEnviando="Enviando…">
        <input type="hidden" name="id" value={appointmentId} />

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-lg font-bold">{textos.pergunta}</legend>
          {TEMAS.map((tema) => (
            <label key={tema} className={CLASSES_CAIXA}>
              <input type="checkbox" name="temas" value={tema} className="size-6 shrink-0" />
              {ROTULO_DO_TEMA[tema]}
            </label>
          ))}
        </fieldset>

        <div className="flex flex-col gap-2">
          <label htmlFor="comentario" className="text-lg font-bold">
            Quer escrever alguma coisa?
          </label>
          <p id="aviso-de-saude" className="text-base text-texto-suave">
            {avisoDeSaude(nomeViaResponsavel)}
          </p>
          <textarea
            id="comentario"
            name="comentario"
            rows={5}
            maxLength={LIMITE_DO_COMENTARIO}
            aria-describedby="aviso-de-saude"
            className={CLASSES_CAMPO}
          />
          <ContadorDeLetras idDoCampo="comentario" limite={LIMITE_DO_COMENTARIO} />
        </div>

        {notaBaixa ? (
          <label className={CLASSES_CAIXA}>
            <input type="checkbox" name="querContato" value="sim" className="size-6 shrink-0" />
            Quero que a clínica me ligue sobre isso
          </label>
        ) : null}
      </FormularioDeAcao>

      <BotaoLink href={`/inicio/avaliar/${appointmentId}/obrigado`} variante="secundario">
        Não, obrigado
      </BotaoLink>
    </CascaPaciente>
  );
}
