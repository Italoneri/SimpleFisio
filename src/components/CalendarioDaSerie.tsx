// Sem "use client": só é usado dentro de CamposDaNovaConsulta, que já é do cliente.
import { useState } from "react";
import { semanasDoMes, somarMeses, type SituacaoDoDia } from "@/features/agenda/calendario";
import { deLocalParaUtc, formatDiaPorExtenso, formatMesEAno } from "@/lib/datas";

type CalendarioDaSerieProps = {
  /** Mês que o calendário mostra primeiro (AAAA-MM). Muda quando o primeiro dia muda. */
  mesInicial: string;
  situacaoDoDia: (dia: string) => SituacaoDoDia;
  alternar: (dia: string) => void;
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

const CLASSES_DA_SETA =
  "flex min-h-11 min-w-11 items-center justify-center rounded-lg text-lg font-bold text-primaria-forte hover:bg-primaria-clara";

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
  const [mes, setMes] = useState(mesInicial);
  const [mesInicialAnterior, setMesInicialAnterior] = useState(mesInicial);
  if (mesInicial !== mesInicialAnterior) {
    setMesInicialAnterior(mesInicial);
    setMes(mesInicial);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <button type="button" onClick={() => setMes(somarMeses(mes, -1))} className={CLASSES_DA_SETA}>
          <span aria-hidden="true">‹</span>
          <span className="sr-only">Mês anterior</span>
        </button>
        <p className="font-bold" aria-live="polite">
          {formatMesEAno(mes)}
        </p>
        <button type="button" onClick={() => setMes(somarMeses(mes, 1))} className={CLASSES_DA_SETA}>
          <span aria-hidden="true">›</span>
          <span className="sr-only">Próximo mês</span>
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {DIAS_DA_SEMANA.map(([letra, nome]) => (
          <abbr key={nome} title={nome} className="text-xs font-bold text-texto-suave no-underline">
            {letra}
          </abbr>
        ))}
        {semanasDoMes(mes)
          .flat()
          .map((dia) =>
            dia.startsWith(mes) ? (
              <Dia key={dia} dia={dia} situacao={situacaoDoDia(dia)} alternar={alternar} />
            ) : (
              <span key={dia} aria-hidden="true" />
            ),
          )}
      </div>

      <ul className="flex flex-wrap gap-x-3 gap-y-1 border-t-2 border-borda pt-2 text-xs">
        {LEGENDA.map(([situacao, rotulo]) => (
          <li key={situacao} className="flex items-center gap-1">
            <span aria-hidden="true" className={`size-3 rounded-sm border-2 ${APARENCIA[situacao].classes}`} />
            {rotulo}
          </li>
        ))}
      </ul>
    </div>
  );
}
