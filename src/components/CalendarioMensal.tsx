// Sem "use client": só é usado dentro de componentes que já são do cliente.
import { Fragment, useState, type ReactNode } from "react";
import { semanasDoMes, somarMeses } from "@/features/agenda/calendario";
import { formatMesEAno } from "@/lib/datas";

type CalendarioMensalProps = {
  /** Mês que o calendário mostra primeiro (AAAA-MM). Quando muda, o calendário volta para ele. */
  mesInicial: string;
  /** Botão (ou célula) de cada dia do mês; os dias dos meses vizinhos ficam em branco. */
  renderizarDia: (dia: string) => ReactNode;
  /** Itens da legenda, embaixo da grade. */
  legenda: ReactNode;
};

const DIAS_DA_SEMANA = [
  ["S", "Segunda"],
  ["T", "Terça"],
  ["Q", "Quarta"],
  ["Q", "Quinta"],
  ["S", "Sexta"],
  ["S", "Sábado"],
  ["D", "Domingo"],
] as const;

const CLASSES_DA_SETA =
  "flex min-h-11 min-w-11 items-center justify-center rounded-lg text-lg font-bold text-primaria-forte hover:bg-primaria-clara";

export function ItemDaLegenda({ classes, rotulo }: { classes: string; rotulo: string }) {
  return (
    <li className="flex items-center gap-1">
      <span aria-hidden="true" className={`size-3 rounded-sm border-2 ${classes}`} />
      {rotulo}
    </li>
  );
}

/** Grade de um mês, de segunda a domingo, com as setas para o mês anterior e o próximo. */
export function CalendarioMensal({ mesInicial, renderizarDia, legenda }: CalendarioMensalProps) {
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
              <Fragment key={dia}>{renderizarDia(dia)}</Fragment>
            ) : (
              <span key={dia} aria-hidden="true" />
            ),
          )}
      </div>

      <ul className="flex flex-wrap gap-x-3 gap-y-1 border-t-2 border-borda pt-2 text-xs">{legenda}</ul>
    </div>
  );
}
