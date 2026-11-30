// Sem "use client": só é usado dentro de CamposDaNovaConsulta, que já é do cliente.
import { deLocalParaUtc, formatDiaPorExtenso } from "@/lib/datas";
import { CLASSES_CAMPO } from "./Campo";

type HorariosDasDatasProps = {
  /** Datas que vão ser marcadas (AAAA-MM-DD), em ordem. */
  dias: readonly string[];
  /** Horário geral da consulta, usado em toda data sem horário próprio. */
  horaGeral: string;
  /** Horário próprio das datas que fogem do horário geral. */
  horaDoDia: ReadonlyMap<string, string>;
  /** Datas que vão ser puladas por atendimento suspenso. */
  suspensos: ReadonlySet<string>;
  mudarHora: (dia: string, hora: string) => void;
};

const diaPorExtenso = (dia: string): string => formatDiaPorExtenso(deLocalParaUtc(dia, "12:00"));

/**
 * Uma linha por data, já no horário geral. Os campos daqui não vão no formulário: só os horários
 * próprios vão, como campos escondidos, para quem não mexe aqui não mandar nada a mais.
 */
export function HorariosDasDatas({ dias, horaGeral, horaDoDia, suspensos, mudarHora }: HorariosDasDatasProps) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
      <legend className="px-2 text-lg font-bold">Horário de cada data</legend>
      <p>
        Se todas as consultas forem no mesmo horário, pode pular esta parte. Para marcar uma data em outro horário,
        troque o horário só dela.
      </p>
      <ul className="flex flex-col divide-y-2 divide-borda">
        {dias.map((dia) => {
          const horaPropria = horaDoDia.get(dia);
          const id = `hora-da-data-${dia}`;
          return (
            <li key={dia} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
              <label htmlFor={id} className={horaPropria ? "font-bold" : undefined}>
                {diaPorExtenso(dia)}
                {horaPropria ? " (horário diferente)" : null}
              </label>
              <input
                id={id}
                type="time"
                value={horaPropria ?? horaGeral}
                onChange={(evento) => mudarHora(dia, evento.target.value)}
                className={`${CLASSES_CAMPO} w-auto`}
              />
              {suspensos.has(dia) ? <p className="w-full text-perigo">Pulada: atendimento suspenso neste horário.</p> : null}
            </li>
          );
        })}
      </ul>
      {[...horaDoDia].map(([dia, hora]) => (
        <input key={dia} type="hidden" name="horaDoDia" value={`${dia}T${hora}`} />
      ))}
    </fieldset>
  );
}
