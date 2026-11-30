// Sem "use client": só é usado dentro de CamposDaNovaConsulta, que já é do cliente.
import type { SituacaoDoDia } from "@/features/agenda/calendario";
import { deLocalParaUtc, formatDiaPorExtenso } from "@/lib/datas";
import { CalendarioMensal, ItemDaLegenda } from "./CalendarioMensal";

type CalendarioDaSerieProps = {
  /** Mês que o calendário mostra primeiro (AAAA-MM). Muda quando o primeiro dia muda. */
  mesInicial: string;
  situacaoDoDia: (dia: string) => SituacaoDoDia;
  alternar: (dia: string) => void;
};

const MEIO_DIA = "12:00";

type AparenciaDoDia = { classes: string; descricao: string; clicavel: boolean; marcado?: boolean; simbolo?: string };

const APARENCIA: Record<SituacaoDoDia, AparenciaDoDia> = {
  marcada: {
    classes: "border-primaria-forte bg-primaria text-white",
    descricao: "consulta marcada. Toque para tirar",
    clicavel: true,
    marcado: true,
  },
  avulsa: {
    classes: "border-primaria-forte bg-primaria text-white",
    descricao: "consulta avulsa marcada. Toque para tirar",
    clicavel: true,
    marcado: true,
    simbolo: "+",
  },
  tirada: {
    classes: "border-dashed border-primaria-forte bg-superficie text-primaria-forte line-through",
    descricao: "tirada da repetição. Toque para marcar de novo",
    clicavel: true,
    marcado: false,
  },
  suspensa_na_serie: {
    classes: "border-perigo bg-perigo-claro text-perigo line-through",
    descricao: "atendimento suspenso neste horário, a consulta não será marcada",
    clicavel: false,
    simbolo: "⊘",
  },
  suspensa: {
    classes: "border-transparent bg-perigo-claro text-perigo",
    descricao: "atendimento suspenso neste horário",
    clicavel: false,
    simbolo: "⊘",
  },
  livre: {
    classes: "border-transparent bg-superficie text-texto hover:border-primaria-forte",
    descricao: "sem consulta. Toque para marcar uma consulta avulsa",
    clicavel: true,
    marcado: false,
  },
  passado: {
    classes: "border-transparent bg-superficie text-texto-suave opacity-60",
    descricao: "já passou",
    clicavel: false,
  },
};

const LEGENDA = [
  ["marcada", "consulta marcada"],
  ["tirada", "tirada da repetição"],
  ["suspensa", "atendimento suspenso"],
] as const;

type DiaProps = { dia: string; situacao: SituacaoDoDia; alternar: (dia: string) => void };

function Dia({ dia, situacao, alternar }: DiaProps) {
  const { classes, descricao, clicavel, marcado, simbolo } = APARENCIA[situacao];
  const porExtenso = formatDiaPorExtenso(deLocalParaUtc(dia, MEIO_DIA));

  return (
    <button
      type="button"
      onClick={() => alternar(dia)}
      disabled={!clicavel}
      aria-pressed={marcado}
      aria-label={`${porExtenso}: ${descricao}`}
      className={`relative flex min-h-11 items-center justify-center rounded-md border-2 text-sm font-bold disabled:cursor-not-allowed ${classes}`}
    >
      {Number(dia.slice(8))}
      {simbolo ? (
        <span aria-hidden="true" className="absolute right-0.5 top-0 text-xs leading-none no-underline">
          {simbolo}
        </span>
      ) : null}
    </button>
  );
}

/**
 * Calendário de um mês com as datas em que a consulta (ou a série) vai cair. Um toque tira uma
 * data da repetição ou acrescenta um dia avulso.
 */
export function CalendarioDaSerie({ mesInicial, situacaoDoDia, alternar }: CalendarioDaSerieProps) {
  return (
    <CalendarioMensal
      mesInicial={mesInicial}
      renderizarDia={(dia) => <Dia dia={dia} situacao={situacaoDoDia(dia)} alternar={alternar} />}
      legenda={LEGENDA.map(([situacao, rotulo]) => (
        <ItemDaLegenda key={situacao} classes={APARENCIA[situacao].classes} rotulo={rotulo} />
      ))}
    />
  );
}
