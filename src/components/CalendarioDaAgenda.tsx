import Link from "next/link";
import {
  LEGENDA_DE_OCUPACAO,
  ocupacaoDoDia,
  semanasDoMes,
  somarMeses,
  suspensoesPorDia,
  textoDaSuspensaoNoDia,
  type Ocupacao,
} from "@/features/agenda/calendario";
import { consultasPorDia } from "@/features/agenda/consultas";
import { suspensoesAtivasEntre } from "@/features/suspensao/suspender";
import { deLocalParaUtc, formatDiaPorExtenso, formatMesEAno } from "@/lib/datas";
import { classesBotaoPequeno } from "./Botao";

type CalendarioDaAgendaProps = {
  dia: string;
  hoje: string;
  /** Mês escolhido nas setas do calendário. Sem ele, o calendário começa fechado no mês do dia aberto. */
  mesAberto: string | undefined;
  linkDoDia: (dia: string) => string;
  linkDoMes: (mes: string) => string;
};

const MEIO_DIA = "12:00";
const DIAS_DA_SEMANA = [
  ["S", "Segunda"],
  ["T", "Terça"],
  ["Q", "Quarta"],
  ["Q", "Quinta"],
  ["S", "Sexta"],
  ["S", "Sábado"],
  ["D", "Domingo"],
] as const;

const CLASSES_DA_OCUPACAO: Record<Ocupacao, string> = {
  livre: "border-transparent bg-superficie text-texto hover:border-primaria-forte",
  pouca: "border-primaria bg-primaria-clara text-primaria-forte",
  media: "border-aviso-texto bg-aviso text-aviso-texto",
  cheia: "border-perigo bg-perigo-claro text-perigo",
};

const OCUPACOES_DA_LEGENDA = ["pouca", "media", "cheia"] as const;

const CLASSES_DA_SETA =
  "flex min-h-11 min-w-11 items-center justify-center rounded-lg text-lg font-bold text-primaria-forte no-underline hover:bg-primaria-clara";

function textoDaQuantidade(quantidade: number): string {
  if (quantidade === 0) return "nenhuma consulta";
  return quantidade === 1 ? "1 consulta" : `${quantidade} consultas`;
}

type DiaDoCalendarioProps = {
  dia: string;
  quantidade: number;
  selecionado: boolean;
  ehHoje: boolean;
  href: string;
  /** "atendimento suspenso das 8h às 12h", quando há suspensão ativa no dia. */
  suspensao: string | undefined;
};

function DiaDoCalendario({ dia, quantidade, selecionado, ehHoje, href, suspensao }: DiaDoCalendarioProps) {
  const porExtenso = formatDiaPorExtenso(deLocalParaUtc(dia, MEIO_DIA));
  const marcaDeHoje = ehHoje ? " (hoje)" : "";
  const marcaDeSuspensao = suspensao ? `, ${suspensao}` : "";
  const destaque = selecionado ? "ring-2 ring-texto ring-offset-1" : "";

  return (
    <Link
      href={href}
      title={suspensao}
      aria-label={`${porExtenso}${marcaDeHoje}: ${textoDaQuantidade(quantidade)}${marcaDeSuspensao}`}
      aria-current={selecionado ? "date" : undefined}
      className={`relative flex min-h-11 flex-col items-center justify-center rounded-md border-2 text-sm font-bold leading-tight no-underline ${CLASSES_DA_OCUPACAO[ocupacaoDoDia(quantidade)]} ${destaque}`}
    >
      <span className={ehHoje ? "underline decoration-2 underline-offset-2" : ""}>{Number(dia.slice(8))}</span>
      {quantidade > 0 ? <span className="text-xs font-normal">{quantidade}</span> : null}
      {suspensao ? <MarcaDeSuspensao className="absolute right-0 top-0" /> : null}
    </Link>
  );
}

/** Símbolo de atendimento suspenso, igual no calendário e na legenda. */
function MarcaDeSuspensao({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`text-xs font-bold leading-none text-perigo ${className}`}>
      ⊘
    </span>
  );
}

function Legenda() {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 border-t-2 border-borda pt-2 text-xs">
      {OCUPACOES_DA_LEGENDA.map((ocupacao) => (
        <li key={ocupacao} className="flex items-center gap-1">
          <span aria-hidden="true" className={`size-3 rounded-sm border-2 ${CLASSES_DA_OCUPACAO[ocupacao]}`} />
          {LEGENDA_DE_OCUPACAO[ocupacao]} consultas
        </li>
      ))}
      <li className="flex items-center gap-1">
        <MarcaDeSuspensao />
        atendimento suspenso
      </li>
    </ul>
  );
}

/** Calendário do mês com a quantidade de consultas por dia. Usa <details>: funciona sem JavaScript. */
export async function CalendarioDaAgenda({ dia, hoje, mesAberto, linkDoDia, linkDoMes }: CalendarioDaAgendaProps) {
  const mes = mesAberto ?? dia.slice(0, 7);
  const periodo = {
    inicio: deLocalParaUtc(`${mes}-01`, "00:00"),
    fim: deLocalParaUtc(`${somarMeses(mes, 1)}-01`, "00:00"),
  };
  const [contagem, suspensoes] = await Promise.all([consultasPorDia(periodo), suspensoesAtivasEntre(periodo)]);
  const suspensasPorDia = suspensoesPorDia(suspensoes);
  const suspensaoDoDia = (diaDaGrade: string): string | undefined => {
    const trechos = suspensasPorDia.get(diaDaGrade);
    return trechos ? textoDaSuspensaoNoDia(diaDaGrade, trechos) : undefined;
  };
  const nomeDoMes = formatMesEAno(mes);

  return (
    // A chave recria o elemento a cada navegação: fecha depois de escolher o dia e fica aberto ao trocar de mês.
    <details key={`${dia}-${mesAberto ?? ""}`} open={mesAberto !== undefined} className="relative">
      <summary className={classesBotaoPequeno("secundario", "w-full cursor-pointer list-none gap-2")}>
        Calendário <span aria-hidden="true">▾</span>
      </summary>
      <div className="absolute left-0 top-full z-10 mt-1 flex w-[20rem] max-w-[calc(100vw-2rem)] flex-col gap-2 rounded-lg border-2 border-primaria-forte bg-superficie p-2 shadow-lg">
        <div className="flex items-center justify-between">
          <Link href={linkDoMes(somarMeses(mes, -1))} scroll={false} className={CLASSES_DA_SETA}>
            <span aria-hidden="true">‹</span>
            <span className="sr-only">Mês anterior</span>
          </Link>
          <p className="font-bold">{nomeDoMes}</p>
          <Link href={linkDoMes(somarMeses(mes, 1))} scroll={false} className={CLASSES_DA_SETA}>
            <span aria-hidden="true">›</span>
            <span className="sr-only">Próximo mês</span>
          </Link>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {DIAS_DA_SEMANA.map(([letra, nome]) => (
            <abbr key={nome} title={nome} className="text-xs font-bold text-texto-suave no-underline">
              {letra}
            </abbr>
          ))}
          {semanasDoMes(mes)
            .flat()
            .map((diaDaGrade) =>
              diaDaGrade.startsWith(mes) ? (
                <DiaDoCalendario
                  key={diaDaGrade}
                  dia={diaDaGrade}
                  quantidade={contagem.get(diaDaGrade) ?? 0}
                  selecionado={diaDaGrade === dia}
                  ehHoje={diaDaGrade === hoje}
                  href={linkDoDia(diaDaGrade)}
                  suspensao={suspensaoDoDia(diaDaGrade)}
                />
              ) : (
                <span key={diaDaGrade} aria-hidden="true" />
              ),
            )}
        </div>

        <Legenda />
      </div>
    </details>
  );
}
