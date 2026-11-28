import type { Metadata } from "next";
import { BotaoLink } from "@/components/Botao";
import { CascaPaciente } from "@/components/CascaPaciente";
import { BotaoLigar } from "@/components/ContatosDaClinica";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { responderPresencaAction } from "@/features/agenda/actions";
import { proximaConsulta } from "@/features/agenda/consultas";
import { requirePatient } from "@/features/auth/http";
import { pacientesDoTelefone } from "@/features/auth/otp";
import { obterClinica } from "@/features/configuracoes/clinica";
import { buscarPaciente } from "@/features/pacientes/cadastro";
import { formatDataPorExtenso, primeiroNome } from "@/lib/datas";
import { ReenviarInscricao } from "./ReenviarInscricao";

export const metadata: Metadata = { title: "Início" };

type Proxima = NonNullable<Awaited<ReturnType<typeof proximaConsulta>>>;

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

export default async function PaginaInicio() {
  const session = await requirePatient();
  const [paciente, consulta, pessoasNoCelular, clinica] = await Promise.all([
    buscarPaciente(session.patientId),
    proximaConsulta(session.patientId),
    pacientesDoTelefone(session.verifiedPhone),
    obterClinica(),
  ]);

  const nome = primeiroNome(paciente?.name ?? "");
  // Quem entrou pelo celular de um responsável vê as consultas de outra pessoa.
  const viaResponsavel = session.verifiedPhone !== paciente?.phone;

  return (
    <CascaPaciente>
      <ReenviarInscricao />
      <h1 className="text-2xl font-bold">{viaResponsavel ? `Consultas de ${nome}` : `Olá, ${nome}`}</h1>

      {consulta ? (
        <>
          <CartaoDaConsulta consulta={consulta} comoChegar={clinica.receptionDirections} />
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
      ) : (
        <>
          <p className="text-2xl font-bold">Você não tem consulta marcada.</p>
          <p className="text-lg">Para marcar, ligue para a clínica.</p>
          <BotaoLigar />
        </>
      )}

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
