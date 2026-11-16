import Link from "next/link";
import { marcarStatusAction } from "@/features/agenda/actions";
import type { ConsultaDaAgenda, StatusMarcavel } from "@/features/agenda/consultas";
import { ROTULO_DA_RESPOSTA, ROTULO_DO_STATUS } from "@/features/agenda/rotulos";
import { podeTransicionar } from "@/features/agenda/status";
import { formatHora } from "@/lib/datas";
import { classesBotaoPequeno } from "./Botao";

type Perfil = "ADMIN" | "PROFISSIONAL";

const ACOES_DE_STATUS: { status: StatusMarcavel; rotulo: string }[] = [
  { status: "CONFIRMADA", rotulo: "Confirmar" },
  { status: "REALIZADA", rotulo: "Realizada" },
  { status: "FALTOU", rotulo: "Faltou" },
];

const CELULA = "border-b border-borda px-3 py-2 text-left align-middle";

function Acoes({ consulta, perfil, agora }: { consulta: ConsultaDaAgenda; perfil: Perfil; agora: Date }) {
  const permitidas = ACOES_DE_STATUS.filter((acao) =>
    podeTransicionar(consulta.status, acao.status, { role: perfil, agora, startsAt: consulta.startsAt }),
  );
  const paciente = consulta.patient.name ?? "paciente removido";

  return (
    <div className="flex flex-wrap gap-2">
      {permitidas.map((acao) => (
        <form key={acao.status} action={marcarStatusAction}>
          <input type="hidden" name="id" value={consulta.id} />
          <input type="hidden" name="status" value={acao.status} />
          <button type="submit" className={classesBotaoPequeno("secundario")}>
            {acao.rotulo}
            <span className="sr-only">: consulta de {paciente}</span>
          </button>
        </form>
      ))}
      {perfil === "ADMIN" ? (
        <Link href={`/admin/agenda/${consulta.id}`} className={classesBotaoPequeno("primario")}>
          Abrir
          <span className="sr-only">: consulta de {paciente}</span>
        </Link>
      ) : null}
    </div>
  );
}

type TabelaDeConsultasProps = {
  consultas: ConsultaDaAgenda[];
  perfil: Perfil;
  legenda: string;
  agora: Date;
};

/** Lista de consultas de um dia, para o painel da equipe. */
export function TabelaDeConsultas({ consultas, perfil, legenda, agora }: TabelaDeConsultasProps) {
  if (consultas.length === 0) return <p>Nenhuma consulta neste dia.</p>;

  return (
    <div className="relative overflow-x-auto">
      <table className="tabela-empilhada w-full border-collapse sm:min-w-[44rem]">
        <caption className="sr-only">{legenda}</caption>
        <thead>
          <tr>
            {["Horário", "Paciente", "Profissional", "Sala", "Situação", "Resposta do paciente", "Ações"].map(
              (titulo) => (
                <th key={titulo} scope="col" className={`${CELULA} border-b-2 font-bold`}>
                  {titulo}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {consultas.map((consulta) => {
            const naoVai = consulta.patientResponse === "NAO_VAI" && consulta.status !== "CANCELADA";
            return (
              <tr key={consulta.id} className={naoVai ? "bg-perigo-claro" : undefined}>
                <th scope="row" className={`${CELULA} whitespace-nowrap font-bold`}>
                  {formatHora(consulta.startsAt)}
                </th>
                <td data-rotulo="Paciente" className={CELULA}>{consulta.patient.name ?? "Paciente removido"}</td>
                <td data-rotulo="Profissional" className={CELULA}>{consulta.professional.name}</td>
                <td data-rotulo="Sala" className={CELULA}>{consulta.room?.name ?? "—"}</td>
                <td data-rotulo="Situação" className={CELULA}>{ROTULO_DO_STATUS[consulta.status]}</td>
                <td data-rotulo="Resposta do paciente" className={`${CELULA} ${naoVai ? "font-bold text-perigo" : ""}`}>
                  {consulta.patientResponse ? ROTULO_DA_RESPOSTA[consulta.patientResponse] : "Sem resposta"}
                </td>
                <td className={CELULA}>
                  <Acoes consulta={consulta} perfil={perfil} agora={agora} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
