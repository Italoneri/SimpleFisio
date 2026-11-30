import Link from "next/link";
import { agendaEntre } from "@/features/agenda/consultas";
import { diasDaSemanaDe, periodoDaAgenda, type Visao } from "@/features/agenda/periodo";
import { deLocalParaUtc, diaLocal, formatDataCurta, formatDiaPorExtenso, somarDias } from "@/lib/datas";
import { classesBotaoPequeno } from "./Botao";
import { CalendarioDaAgenda } from "./CalendarioDaAgenda";
import { TabelaDeConsultas } from "./TabelaDeConsultas";

type AgendaDaEquipeProps = {
  /** Caminho da página, para montar os links de navegação. */
  caminho: string;
  dia: string;
  visao: Visao;
  /** Mês aberto no calendário (AAAA-MM), quando a pessoa navega pelos meses. */
  mesDoCalendario: string | undefined;
};

const MEIO_DIA = "12:00";
const DIAS_POR_SEMANA = 7;

const CLASSES_ITEM_DO_SELETOR =
  "flex min-h-11 items-center rounded-lg px-3 text-sm font-bold text-primaria-forte no-underline hover:bg-primaria-clara";

type SeletorDeDiaProps = { dia: string; hoje: string; link: (novoDia: string) => string };

/** Botão que abre a lista com os dias da semana. Usa <details>: funciona sem JavaScript. */
function SeletorDeDia({ dia, hoje, link }: SeletorDeDiaProps) {
  const rotulo = (umDia: string): string => {
    const curto = formatDataCurta(deLocalParaUtc(umDia, MEIO_DIA));
    const comMaiuscula = curto.charAt(0).toUpperCase() + curto.slice(1);
    return umDia === hoje ? `${comMaiuscula} (hoje)` : comMaiuscula;
  };

  return (
    // A chave por dia recria o elemento a cada navegação, o que fecha a lista depois da escolha.
    <details key={dia} className="relative">
      <summary className={classesBotaoPequeno("secundario", "w-full cursor-pointer list-none gap-2")}>
        <span className="sr-only">Trocar o dia. Dia aberto: </span>
        {rotulo(dia)} <span aria-hidden="true">▾</span>
      </summary>
      <div className="absolute left-0 top-full z-10 mt-1 flex w-64 max-w-[calc(100vw-2rem)] flex-col gap-1 rounded-lg border-2 border-primaria-forte bg-superficie p-2 shadow-lg">
        <ul className="flex flex-col gap-1">
          {diasDaSemanaDe(dia).map((diaDaLista) => (
            <li key={diaDaLista}>
              <Link
                href={link(diaDaLista)}
                aria-current={diaDaLista === dia ? "date" : undefined}
                className={`${CLASSES_ITEM_DO_SELETOR} ${diaDaLista === dia ? "bg-primaria-clara" : ""}`}
              >
                {rotulo(diaDaLista)}
              </Link>
            </li>
          ))}
        </ul>
        <div className="grid grid-cols-2 gap-1 border-t-2 border-borda pt-2">
          <Link href={link(somarDias(dia, -DIAS_POR_SEMANA))} className={CLASSES_ITEM_DO_SELETOR}>
            ← Semana anterior
          </Link>
          <Link href={link(somarDias(dia, DIAS_POR_SEMANA))} className={`${CLASSES_ITEM_DO_SELETOR} justify-end`}>
            Próxima semana →
          </Link>
        </div>
      </div>
    </details>
  );
}

/** Agenda por dia ou por semana, para a recepção. */
export async function AgendaDaEquipe({ caminho, dia, visao, mesDoCalendario }: AgendaDaEquipeProps) {
  const agora = new Date();
  const hoje = diaLocal(agora);
  const periodo = periodoDaAgenda(dia, visao);
  const consultas = await agendaEntre({ inicio: periodo.inicio, fim: periodo.fim });

  const link = (novoDia: string, novaVisao: Visao = visao, calendario?: string): string => {
    const parametros = new URLSearchParams({ dia: novoDia, visao: novaVisao, ...(calendario ? { calendario } : {}) });
    return `${caminho}?${parametros.toString()}`;
  };
  const rotuloDoPeriodo = visao === "dia" ? "dia" : "semana";

  return (
    <div className="flex flex-col gap-5">
      <nav aria-label="Período da agenda" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {visao === "dia" ? (
          <SeletorDeDia dia={dia} hoje={hoje} link={link} />
        ) : (
          <Link href={link(periodo.anterior)} className={classesBotaoPequeno()}>
            ← Semana anterior
          </Link>
        )}
        <Link href={link(hoje)} className={classesBotaoPequeno()}>
          Hoje
        </Link>
        <CalendarioDaAgenda
          dia={dia}
          hoje={hoje}
          mesAberto={mesDoCalendario}
          linkDoDia={(novoDia) => link(novoDia, "dia")}
          linkDoMes={(mes) => link(dia, visao, mes)}
        />
        {visao === "semana" ? (
          <Link href={link(periodo.proximo)} className={classesBotaoPequeno()}>
            Próxima semana →
          </Link>
        ) : null}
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
              legenda={`Consultas de ${titulo}`}
              agora={agora}
            />
          </section>
        );
      })}
    </div>
  );
}
