"use client";

import { useEffect, useRef, useState } from "react";
import { diasSuspensosComHorarios, situacaoNoCalendario } from "@/features/agenda/calendario";
import { diasDoPadrao, diasEscolhidos, type Intervalo } from "@/features/agenda/recorrencia";
import { CalendarioDaSerie } from "./CalendarioDaSerie";
import { Campo } from "./Campo";
import { EscolherPaciente } from "./EscolherPaciente";
import { HorariosDasDatas } from "./HorariosDasDatas";

type Paciente = { id: string; name: string };

type CamposDaNovaConsultaProps = {
  pacientes: readonly Paciente[];
  diaInicial: string;
  hoje: string;
  duracaoMin: number;
  /** Suspensões de atendimento ativas nos próximos meses. */
  suspensoes: readonly Intervalo[];
};

const DIAS_DA_SEMANA = [
  { valor: 1, rotulo: "Segunda" },
  { valor: 2, rotulo: "Terça" },
  { valor: 3, rotulo: "Quarta" },
  { valor: 4, rotulo: "Quinta" },
  { valor: 5, rotulo: "Sexta" },
  { valor: 6, rotulo: "Sábado" },
  { valor: 0, rotulo: "Domingo" },
];

const MIN_SEMANAS = 1;
const MAX_SEMANAS = 26;
const SEMANAS_PADRAO = 8;
const FORMATO_DE_DIA = /^\d{4}-\d{2}-\d{2}$/;
const FORMATO_DE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** O campo pode estar vazio ou fora do limite enquanto a pessoa digita; a prévia usa o valor mais próximo. */
function semanasDaPrevia(texto: string): number {
  const semanas = Math.trunc(Number(texto));
  if (!Number.isFinite(semanas) || semanas < MIN_SEMANAS) return MIN_SEMANAS;
  return Math.min(semanas, MAX_SEMANAS);
}

const alternarNaLista = (lista: readonly string[], dia: string): string[] =>
  lista.includes(dia) ? lista.filter((item) => item !== dia) : [...lista, dia];

/** Com uma data só, o campo Horário já basta. */
const MINIMO_DE_DATAS_PARA_HORARIOS = 2;

const quantasConsultas = (n: number): string =>
  n === 1 ? "1 consulta será marcada." : `${n} consultas serão marcadas.`;

const quantasPuladas = (n: number): string =>
  n === 1 ? "1 data pulada: atendimento suspenso." : `${n} datas puladas: atendimento suspenso.`;

type ResumoProps = { diaEscolhido: boolean; horaEscolhida: boolean; marcadas: number; puladas: number };

function Resumo({ diaEscolhido, horaEscolhida, marcadas, puladas }: ResumoProps) {
  if (!diaEscolhido) return <p>Escolha o dia para ver as datas no calendário.</p>;

  return (
    <div className="flex flex-col gap-1">
      <p className="font-bold">{marcadas > 0 ? quantasConsultas(marcadas) : "Nenhuma data marcada. Toque num dia."}</p>
      {puladas > 0 ? <p className="text-perigo">{quantasPuladas(puladas)}</p> : null}
      {horaEscolhida ? null : <p>Escolha o horário para ver os dias com atendimento suspenso.</p>}
    </div>
  );
}

/**
 * Campos da nova consulta com o calendário das datas ao lado. O calendário envia só o que mudou
 * em relação à repetição (dias tirados e dias avulsos): sem JavaScript, vale a repetição.
 */
export function CamposDaNovaConsulta({ pacientes, diaInicial, hoje, duracaoMin, suspensoes }: CamposDaNovaConsultaProps) {
  const [dia, setDia] = useState(diaInicial);
  const [hora, setHora] = useState("");
  const [diasDaSemana, setDiasDaSemana] = useState<number[]>([]);
  const [semanas, setSemanas] = useState(String(SEMANAS_PADRAO));
  const [desmarcadas, setDesmarcadas] = useState<string[]>([]);
  const [extras, setExtras] = useState<string[]>([]);
  const [horasProprias, setHorasProprias] = useState<ReadonlyMap<string, string>>(new Map());
  const diasDaSemanaRef = useRef<HTMLDivElement>(null);
  const [remontagens, setRemontagens] = useState(0);

  useEffect(() => {
    const formulario = diasDaSemanaRef.current?.closest("form");
    if (!formulario) return;
    // O React limpa o formulário depois de cada envio. Campos de texto controlados voltam sozinhos,
    // caixas de marcar não: recriá-las devolve a marcação que está no estado.
    const remontar = (): void => setRemontagens((atual) => atual + 1);
    formulario.addEventListener("reset", remontar);
    return () => formulario.removeEventListener("reset", remontar);
  }, []);

  const diaEscolhido = FORMATO_DE_DIA.test(dia);
  const horaEscolhida = FORMATO_DE_HORA.test(hora);
  const padrao = diaEscolhido ? diasDoPadrao({ primeiroDia: dia, diasDaSemana, semanas: semanasDaPrevia(semanas) }) : [];
  const doPadrao = new Set(padrao);
  // Ao mudar a repetição, o que deixou de fazer sentido some sozinho.
  const tiradas = desmarcadas.filter((umDia) => doPadrao.has(umDia));
  const avulsas = extras.filter((umDia) => !doPadrao.has(umDia));
  const escolhidos = diasEscolhidos({ padrao, desmarcadas: tiradas, extras: avulsas });
  const listaDeHorarios = escolhidos.length >= MINIMO_DE_DATAS_PARA_HORARIOS;
  // Horário próprio de uma data que saiu da lista, ou igual ao geral, não muda nada.
  const horaDoDia = new Map(
    [...horasProprias].filter(([umDia, horaPropria]) => listaDeHorarios && escolhidos.includes(umDia) && horaPropria !== hora),
  );
  const suspensos = horaEscolhida
    ? diasSuspensosComHorarios(suspensoes, { hora, duracaoMin, horaDoDia })
    : new Set<string>();
  const puladas = escolhidos.filter((umDia) => suspensos.has(umDia)).length;
  const previa = { hoje, padrao: doPadrao, escolhidos: new Set(escolhidos), suspensos };

  function alternar(umDia: string): void {
    if (doPadrao.has(umDia)) setDesmarcadas(alternarNaLista(tiradas, umDia));
    else setExtras(alternarNaLista(avulsas, umDia));
  }

  function mudarHoraDoDia(umDia: string, horaPropria: string): void {
    setHorasProprias((atuais) => {
      const novas = new Map(atuais);
      if (FORMATO_DE_HORA.test(horaPropria)) novas.set(umDia, horaPropria);
      else novas.delete(umDia);
      return novas;
    });
  }

  function alternarDiaDaSemana(valor: number): void {
    setDiasDaSemana((atuais) => (atuais.includes(valor) ? atuais.filter((d) => d !== valor) : [...atuais, valor]));
  }

  return (
    <>
      <div className="flex flex-col gap-4 lg:col-start-1">
        <EscolherPaciente pacientes={pacientes} />
        <Campo
          name="dia"
          rotulo="Dia (ou primeiro dia da repetição)"
          type="date"
          value={dia}
          onChange={(evento) => setDia(evento.target.value)}
          required
        />
        <Campo name="hora" rotulo="Horário" type="time" value={hora} onChange={(evento) => setHora(evento.target.value)} required />

        <fieldset className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
          <legend className="px-2 text-lg font-bold">Repetir toda semana (opcional)</legend>
          <p>
            Para sessões recorrentes, marque os dias da semana e informe por quantas semanas. No calendário,
            toque numa data para tirá-la ou para acrescentar um dia avulso. Se alguma data já tiver consulta
            deste paciente, nenhuma consulta é criada. Datas com atendimento suspenso são puladas, e o aviso
            ao paciente diz quais.
          </p>
          <div key={remontagens} ref={diasDaSemanaRef} className="flex flex-wrap gap-x-5 gap-y-2">
            {DIAS_DA_SEMANA.map((diaDaSemana) => (
              <label key={diaDaSemana.valor} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  name="diasDaSemana"
                  value={diaDaSemana.valor}
                  checked={diasDaSemana.includes(diaDaSemana.valor)}
                  onChange={() => alternarDiaDaSemana(diaDaSemana.valor)}
                  className="size-6"
                />
                {diaDaSemana.rotulo}
              </label>
            ))}
          </div>
          <Campo
            name="semanas"
            rotulo="Por quantas semanas"
            type="number"
            min={MIN_SEMANAS}
            max={MAX_SEMANAS}
            value={semanas}
            onChange={(evento) => setSemanas(evento.target.value)}
          />
        </fieldset>

        {listaDeHorarios ? (
          <HorariosDasDatas
            dias={escolhidos}
            horaGeral={hora}
            horaDoDia={horaDoDia}
            suspensos={suspensos}
            mudarHora={mudarHoraDoDia}
          />
        ) : null}

        {tiradas.map((umDia) => (
          <input key={umDia} type="hidden" name="desmarcadas" value={umDia} />
        ))}
        {avulsas.map((umDia) => (
          <input key={umDia} type="hidden" name="extras" value={umDia} />
        ))}
      </div>

      <aside aria-labelledby="titulo-do-calendario" className="lg:col-start-2 lg:row-span-3 lg:row-start-1">
        <div className="flex flex-col gap-3 rounded-xl border-2 border-borda bg-superficie p-3 lg:sticky lg:top-4">
          <h2 id="titulo-do-calendario" className="text-lg font-bold">
            Datas das consultas
          </h2>
          <CalendarioDaSerie
            mesInicial={(diaEscolhido ? dia : hoje).slice(0, 7)}
            situacaoDoDia={(umDia) => situacaoNoCalendario(umDia, previa)}
            alternar={alternar}
          />
          <div aria-live="polite">
            <Resumo
              diaEscolhido={diaEscolhido}
              horaEscolhida={horaEscolhida}
              marcadas={escolhidos.length - puladas}
              puladas={puladas}
            />
          </div>
        </div>
      </aside>
    </>
  );
}
