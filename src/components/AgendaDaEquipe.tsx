import Link from "next/link";
import { agendaEntre } from "@/features/agenda/consultas";
import { periodoDaAgenda, type Visao } from "@/features/agenda/periodo";
import { deLocalParaUtc, diaLocal, formatDiaPorExtenso } from "@/lib/datas";
import { classesBotaoPequeno } from "./Botao";
import { TabelaDeConsultas } from "./TabelaDeConsultas";

type AgendaDaEquipeProps = {
  /** Caminho da página, para montar os links de navegação. */
  caminho: string;
  perfil: "ADMIN" | "PROFISSIONAL";
  dia: string;
  visao: Visao;
  professionalId?: string;
};

const MEIO_DIA = "12:00";

/** Agenda por dia ou por semana, usada pelo admin (todos os profissionais) e pelo profissional (só a dele). */
export async function AgendaDaEquipe({ caminho, perfil, dia, visao, professionalId }: AgendaDaEquipeProps) {
  const agora = new Date();
  const periodo = periodoDaAgenda(dia, visao);
  const consultas = await agendaEntre({ inicio: periodo.inicio, fim: periodo.fim, professionalId });

  const link = (novoDia: string, novaVisao: Visao = visao): string => {
    const parametros = new URLSearchParams({ dia: novoDia, visao: novaVisao });
    if (perfil === "ADMIN" && professionalId) parametros.set("profissional", professionalId);
    return `${caminho}?${parametros.toString()}`;
  };
  const rotuloDoPeriodo = visao === "dia" ? "dia" : "semana";

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Período da agenda" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        <Link href={link(periodo.anterior)} className={classesBotaoPequeno()}>
          ← {visao === "dia" ? "Dia anterior" : "Semana anterior"}
        </Link>
        <Link href={link(diaLocal(agora))} className={classesBotaoPequeno()}>
          Hoje
        </Link>
        <Link href={link(periodo.proximo)} className={classesBotaoPequeno()}>
          {visao === "dia" ? "Próximo dia" : "Próxima semana"} →
        </Link>
        <Link href={link(dia, visao === "dia" ? "semana" : "dia")} className={classesBotaoPequeno()}>
          Ver por {visao === "dia" ? "semana" : "dia"}
        </Link>
      </nav>

      <p className="sr-only" role="status">
        Mostrando a agenda por {rotuloDoPeriodo}.
      </p>

      {periodo.dias.map((diaDaLista) => {
        const titulo = formatDiaPorExtenso(deLocalParaUtc(diaDaLista, MEIO_DIA));
        const doDia = consultas.filter((consulta) => diaLocal(consulta.startsAt) === diaDaLista);
        return (
          <section key={diaDaLista} aria-labelledby={`dia-${diaDaLista}`} className="flex flex-col gap-2">
            <h2 id={`dia-${diaDaLista}`} className="text-lg font-bold">
              {titulo}
            </h2>
            <TabelaDeConsultas
              consultas={doDia}
              perfil={perfil}
              legenda={`Consultas de ${titulo}`}
              agora={agora}
            />
          </section>
        );
      })}
    </div>
  );
}
