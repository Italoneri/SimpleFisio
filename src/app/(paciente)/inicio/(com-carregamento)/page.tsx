import type { Metadata } from "next";
import { BotaoLink, classesBotao } from "@/components/Botao";
import { CascaPaciente } from "@/components/CascaPaciente";
import { BotaoLigar } from "@/components/ContatosDaClinica";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { responderPresencaAction } from "@/features/agenda/actions";
import { proximaConsulta } from "@/features/agenda/consultas";
import { requirePatient } from "@/features/auth/http";
import { avaliacaoPendente } from "@/features/avaliacoes/avaliacoes";
import { pacientesDoTelefone } from "@/features/auth/otp";
import { obterClinica } from "@/features/configuracoes/clinica";
import { buscarPaciente } from "@/features/pacientes/cadastro";
import { recadosDeSuspensao } from "@/features/suspensao/avisos";
import { textoDoRecado } from "@/features/suspensao/regras";
import { formatDataPorExtenso, formatDiaPorExtenso, primeiroNome } from "@/lib/datas";
import { tituloDaAvaliacao } from "../avaliar/contexto";
import { MarcarComoCiente } from "./MarcarComoCiente";
import { ReenviarInscricao } from "./ReenviarInscricao";

export const metadata: Metadata = { title: "Início" };

type Proxima = NonNullable<Awaited<ReturnType<typeof proximaConsulta>>>;
type Recado = Awaited<ReturnType<typeof recadosDeSuspensao>>[number];
type Avaliacao = NonNullable<Awaited<ReturnType<typeof avaliacaoPendente>>>;

/**
 * Consultas canceladas porque a clínica não terá atendimento. Sem isto, quem não ativou os
 * lembretes abriria o aplicativo e veria só "Você não tem consulta marcada", sem saber por quê.
 */
function RecadoDeSuspensao({ recados, nomeDoPaciente }: { recados: Recado[]; nomeDoPaciente: string | null }) {
  return (
    <section
      aria-labelledby="recado-suspensao"
      className="flex flex-col gap-3 rounded-2xl border-4 border-perigo bg-perigo-claro p-4"
    >
      <h2 id="recado-suspensao" className="text-lg font-bold">
        A clínica não terá atendimento
      </h2>
      {recados.map((recado) => (
        <p key={recado.id} className="text-xl leading-snug font-semibold">
          {textoDoRecado(recado.startsAt, nomeDoPaciente)}
        </p>
      ))}
      <BotaoLigar />
      <MarcarComoCiente />
    </section>
  );
}

const MENSAGEM_DA_RESPOSTA = {
  VAI: "Você avisou que vai comparecer.",
  NAO_VAI: "Você avisou que não vai poder ir. Para marcar outro dia, ligue para a clínica.",
} as const;

/** O aplicativo leva o paciente até a recepção: não diz com quem nem em qual sala. */
function CartaoDaConsulta({ consulta, comoChegar }: { consulta: Proxima; comoChegar: string | null }) {
  return (
    <section
      aria-labelledby="proxima"
      className="rounded-2xl border-4 border-primaria-forte bg-superficie p-4"
    >
      <h2 id="proxima" className="text-lg font-bold text-primaria-forte">
        Sua próxima consulta
      </h2>
      <p className="mt-1 text-2xl leading-snug font-bold wrap-break-word">{formatDataPorExtenso(consulta.startsAt)}</p>
      <p className="mt-2 text-lg">Venha à recepção da Fisioterapia.</p>
      {comoChegar ? <p className="text-lg">{comoChegar}</p> : null}
    </section>
  );
}

const RECADO_DA_DISPENSA = "Tudo bem. Não vamos perguntar sobre esta consulta.";

/** Convite para avaliar a consulta que acabou. Borda diferente da próxima consulta e do recado de suspensão. */
function CartaoDaAvaliacao({ avaliacao, nomeViaResponsavel }: { avaliacao: Avaliacao; nomeViaResponsavel: string | null }) {
  return (
    <section aria-labelledby="avaliacao" className="flex flex-col gap-3 rounded-2xl border-4 border-borda bg-superficie p-4">
      <h2 id="avaliacao" className="text-lg font-bold">
        {tituloDaAvaliacao(nomeViaResponsavel)}
      </h2>
      <p className="text-2xl leading-snug font-bold wrap-break-word">{formatDiaPorExtenso(avaliacao.startsAt)}</p>
      <BotaoLink href={`/inicio/avaliar/${avaliacao.appointmentId}`} variante="secundario">
        Avaliar a consulta
      </BotaoLink>
    </section>
  );
}

function BotaoVou({ consulta, variante }: { consulta: Proxima; variante: "primario" | "secundario" }) {
  return (
    <FormularioDeAcao
      acao={responderPresencaAction}
      rotuloDoBotao="Vou comparecer"
      rotuloEnviando="Avisando a clínica…"
      variante={variante}
    >
      <input type="hidden" name="id" value={consulta.id} />
      <input type="hidden" name="resposta" value="VAI" />
    </FormularioDeAcao>
  );
}

/** Uma ação principal por tela: confirmar presença, ou ligar se a pessoa avisou que não vai. */
async function RespostaDoPaciente({ consulta }: { consulta: Proxima }) {
  if (consulta.startsAt <= new Date()) return null;

  if (consulta.patientResponse === "NAO_VAI") {
    return (
      <>
        <BotaoLigar />
        <BotaoVou consulta={consulta} variante="secundario" />
      </>
    );
  }
  return (
    <>
      {consulta.patientResponse === "VAI" ? null : <BotaoVou consulta={consulta} variante="primario" />}
      <BotaoLink href="/inicio/nao-vou" variante="secundario">
        Não vou poder ir
      </BotaoLink>
    </>
  );
}

export default async function PaginaInicio({ searchParams }: PageProps<"/inicio">) {
  const session = await requirePatient();
  const [paciente, consulta, pessoasNoCelular, clinica, recados, avaliacao, { avaliacao: avisoDaAvaliacao }] = await Promise.all([
    buscarPaciente(session.patientId),
    proximaConsulta(session.patientId),
    pacientesDoTelefone(session.verifiedPhone),
    obterClinica(),
    recadosDeSuspensao(session.patientId),
    avaliacaoPendente(session),
    searchParams,
  ]);

  const nome = primeiroNome(paciente?.name ?? "");
  // Quem entrou pelo celular de um responsável vê as consultas de outra pessoa.
  const viaResponsavel = session.verifiedPhone !== paciente?.phone;

  return (
    <CascaPaciente>
      <ReenviarInscricao />
      <h1 className="text-2xl font-bold">{viaResponsavel ? `Consultas de ${nome}` : `Olá, ${nome}`}</h1>

      {recados.length > 0 ? <RecadoDeSuspensao recados={recados} nomeDoPaciente={viaResponsavel ? nome : null} /> : null}

      {consulta ? (
        <>
          <CartaoDaConsulta consulta={consulta} comoChegar={clinica.receptionDirections} />
          {clinica.mapsUrl ? (
            <a href={clinica.mapsUrl} target="_blank" rel="noopener noreferrer" className={classesBotao("secundario")}>
              Ver no Maps
            </a>
          ) : null}
          {consulta.patientResponse ? (
            <p
              role="status"
              className="rounded-lg border-2 border-primaria-forte bg-primaria-clara px-4 py-3 text-lg font-semibold text-primaria-forte"
            >
              {MENSAGEM_DA_RESPOSTA[consulta.patientResponse]}
            </p>
          ) : null}
          <RespostaDoPaciente consulta={consulta} />
        </>
      ) : recados.length > 0 ? (
        // O recado já tem o botão de ligar: uma ação principal por tela.
        <p className="text-2xl font-bold">Você não tem outra consulta marcada.</p>
      ) : (
        <>
          <p className="text-2xl font-bold">Você não tem consulta marcada.</p>
          <p className="text-lg">Para marcar, ligue para a clínica.</p>
          <BotaoLigar />
        </>
      )}

      {avisoDaAvaliacao === "dispensada" ? (
        <p
          role="status"
          className="rounded-lg border-2 border-primaria-forte bg-primaria-clara px-4 py-3 text-lg font-semibold text-primaria-forte"
        >
          {RECADO_DA_DISPENSA}
        </p>
      ) : null}

      {avaliacao ? (
        <CartaoDaAvaliacao avaliacao={avaliacao} nomeViaResponsavel={viaResponsavel ? nome : null} />
      ) : null}

      <div className="mt-4 flex flex-col gap-3 border-t-2 border-borda pt-5">
        <BotaoLink href="/notificacoes" variante="secundario">
          Lembretes no celular
        </BotaoLink>
        {pessoasNoCelular.length > 1 ? (
          <BotaoLink href="/entrar/quem" variante="secundario">
            Trocar de pessoa
          </BotaoLink>
        ) : null}
        <BotaoLink href="/inicio/sair" variante="secundario">
          Sair
        </BotaoLink>
      </div>
    </CascaPaciente>
  );
}
