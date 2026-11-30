"use client";

import { useState } from "react";
import { suspensoesPorDia } from "@/features/agenda/calendario";
import type { Intervalo } from "@/features/agenda/recorrencia";
import { ATALHOS_DE_HORARIO, quantasSeriamCanceladas, validarIntervalo } from "@/features/suspensao/regras";
import { deLocalParaUtc, formatDiaPorExtenso } from "@/lib/datas";
import { classesBotaoPequeno } from "./Botao";
import { CalendarioMensal, ItemDaLegenda } from "./CalendarioMensal";
import { Campo } from "./Campo";

type CamposDaSuspensaoProps = {
  hoje: string;
  agora: Date;
  /** Dias já marcados ao abrir a tela (vindos da agenda ou do "Voltar" da confirmação). */
  diasIniciais: readonly string[];
  dasInicial: string;
  asInicial: string;
  /** Consultas ativas dos próximos meses, só os horários: o calendário conta o que seria cancelado. */
  consultas: readonly Intervalo[];
  /** Suspensões ativas dos próximos meses, para marcar os dias que já têm alguma. */
  suspensoes: readonly Intervalo[];
};

type SituacaoDoDia = "escolhido" | "ja_suspenso" | "livre" | "passado";

type AparenciaDoDia = { classes: string; descricao: string; clicavel: boolean; marcado?: boolean };

const APARENCIA: Record<SituacaoDoDia, AparenciaDoDia> = {
  escolhido: {
    classes: "border-perigo bg-perigo text-white",
    descricao: "será suspenso. Toque para tirar",
    clicavel: true,
    marcado: true,
  },
  ja_suspenso: {
    classes: "border-transparent bg-perigo-claro text-perigo",
    descricao: "já tem atendimento suspenso. Toque para suspender outro horário",
    clicavel: true,
    marcado: false,
  },
  livre: {
    classes: "border-transparent bg-superficie text-texto hover:border-perigo",
    descricao: "com atendimento. Toque para suspender",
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
  ["escolhido", "será suspenso (embaixo: consultas canceladas)"],
  ["ja_suspenso", "já suspenso"],
] as const;

const DIA_TODO = ATALHOS_DE_HORARIO[0];
const MEIO_DIA = "12:00";

const quantasConsultas = (n: number): string => (n === 1 ? "1 consulta será cancelada" : `${n} consultas serão canceladas`);

type DiaProps = { dia: string; situacao: SituacaoDoDia; canceladas: number | null; alternar: (dia: string) => void };

function Dia({ dia, situacao, canceladas, alternar }: DiaProps) {
  const { classes, descricao, clicavel, marcado } = APARENCIA[situacao];
  const porExtenso = formatDiaPorExtenso(deLocalParaUtc(dia, MEIO_DIA));
  const contagem = canceladas === null ? "" : `. ${quantasConsultas(canceladas)}`;

  // A contagem fica fora do botão: dentro, o número visível não bateria com o rótulo lido em voz alta.
  return (
    <div className="flex flex-col items-stretch gap-0.5">
      <button
        type="button"
        onClick={() => alternar(dia)}
        disabled={!clicavel}
        aria-pressed={marcado}
        aria-label={`${porExtenso}: ${descricao}${contagem}`}
        className={`flex min-h-11 items-center justify-center rounded-md border-2 text-sm font-bold disabled:cursor-not-allowed ${classes}`}
      >
        {Number(dia.slice(8))}
      </button>
      <span aria-hidden="true" className="min-h-4 text-xs font-bold leading-4 text-perigo">
        {canceladas}
      </span>
    </div>
  );
}

type ResumoProps = { dias: number; canceladas: number | null };

function Resumo({ dias, canceladas }: ResumoProps) {
  if (dias === 0) return <p>Toque nos dias em que não haverá atendimento.</p>;
  const quantosDias = dias === 1 ? "1 dia marcado" : `${dias} dias marcados`;
  return (
    <div className="flex flex-col gap-1">
      <p className="font-bold">{quantosDias}.</p>
      <p>
        {canceladas === null
          ? "Escolha o horário para ver quantas consultas serão canceladas."
          : `${quantasConsultas(canceladas)}.`}
      </p>
    </div>
  );
}

/**
 * Dias e horário da suspensão, com o calendário ao lado. O horário vale para todos os dias
 * marcados; embaixo de cada dia marcado, quantas consultas a suspensão cancelaria.
 */
export function CamposDaSuspensao({
  hoje,
  agora,
  diasIniciais,
  dasInicial,
  asInicial,
  consultas,
  suspensoes,
}: CamposDaSuspensaoProps) {
  const [dias, setDias] = useState<readonly string[]>(diasIniciais);
  const [das, setDas] = useState(dasInicial);
  const [as, setAs] = useState(asInicial);

  const jaSuspensos = suspensoesPorDia(suspensoes);
  const escolhidos = new Set(dias);
  const emOrdem = [...escolhidos].sort();

  function canceladasNoDia(dia: string): number | null {
    const intervalo = validarIntervalo({ dia, das, as }, agora);
    return intervalo.ok ? quantasSeriamCanceladas(consultas, intervalo.value, agora) : null;
  }

  function situacaoDoDia(dia: string): SituacaoDoDia {
    if (escolhidos.has(dia)) return "escolhido";
    if (dia < hoje) return "passado";
    return jaSuspensos.has(dia) ? "ja_suspenso" : "livre";
  }

  function alternar(dia: string): void {
    setDias((atuais) => (atuais.includes(dia) ? atuais.filter((d) => d !== dia) : [...atuais, dia]));
  }

  const porDia = emOrdem.map(canceladasNoDia);
  const total = porDia.every((n) => n !== null) ? porDia.reduce<number>((soma, n) => soma + (n ?? 0), 0) : null;

  return (
    <>
      <div className="flex flex-col gap-4 lg:col-start-1">
        <Campo name="das" rotulo="Das" type="time" value={das} onChange={(evento) => setDas(evento.target.value)} required />
        <Campo name="as" rotulo="Às" type="time" value={as} onChange={(evento) => setAs(evento.target.value)} required />
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold">Atalho:</span>
          {/* type="button": o Enter num campo precisa usar o botão principal, não o atalho. */}
          <button
            type="button"
            onClick={() => {
              setDas(DIA_TODO.das);
              setAs(DIA_TODO.as);
            }}
            className={classesBotaoPequeno("secundario")}
          >
            {DIA_TODO.rotulo}
          </button>
        </div>
        <p className="text-texto-suave">O horário vale para todos os dias marcados no calendário.</p>

        <noscript>
          <Campo name="dia" rotulo="Dia" type="date" defaultValue={diasIniciais[0]} />
        </noscript>
        {emOrdem.map((dia) => (
          <input key={dia} type="hidden" name="dia" value={dia} />
        ))}
      </div>

      <aside aria-labelledby="titulo-do-calendario" className="lg:col-start-2 lg:row-span-3 lg:row-start-1">
        <div className="flex flex-col gap-3 rounded-xl border-2 border-borda bg-superficie p-3 lg:sticky lg:top-4">
          <h2 id="titulo-do-calendario" className="text-lg font-bold">
            Dias sem atendimento
          </h2>
          <CalendarioMensal
            mesInicial={(diasIniciais[0] ?? hoje).slice(0, 7)}
            renderizarDia={(dia) => (
              <Dia
                dia={dia}
                situacao={situacaoDoDia(dia)}
                canceladas={escolhidos.has(dia) ? canceladasNoDia(dia) : null}
                alternar={alternar}
              />
            )}
            legenda={LEGENDA.map(([situacao, rotulo]) => (
              <ItemDaLegenda key={situacao} classes={APARENCIA[situacao].classes} rotulo={rotulo} />
            ))}
          />
          <div aria-live="polite">
            <Resumo dias={emOrdem.length} canceladas={total} />
          </div>
        </div>
      </aside>
    </>
  );
}
