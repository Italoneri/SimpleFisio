import { deLocalParaUtc, diaLocal, formatHora, somarDias } from "@/lib/datas";
import { diasDaSemanaDe } from "./periodo";
import { intervaloNoDia, sobrepoe, type Intervalo } from "./recorrencia";

/** Ocupação de um dia no calendário, pela quantidade de consultas marcadas. */
export type Ocupacao = "livre" | "pouca" | "media" | "cheia";

const MINIMO_PARA_MEDIA = 10;
const MINIMO_PARA_CHEIA = 20;
const DIAS_POR_SEMANA = 7;
const FORMATO_DE_MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Texto da legenda de cada cor; acompanha os limites acima. */
export const LEGENDA_DE_OCUPACAO: Record<Exclude<Ocupacao, "livre">, string> = {
  pouca: `1 a ${MINIMO_PARA_MEDIA - 1}`,
  media: `${MINIMO_PARA_MEDIA} a ${MINIMO_PARA_CHEIA - 1}`,
  cheia: `${MINIMO_PARA_CHEIA} ou mais`,
};

export function ocupacaoDoDia(quantidade: number): Ocupacao {
  if (quantidade <= 0) return "livre";
  if (quantidade < MINIMO_PARA_MEDIA) return "pouca";
  if (quantidade < MINIMO_PARA_CHEIA) return "media";
  return "cheia";
}

/** Mês AAAA-MM vindo da URL; qualquer coisa inválida vira undefined (calendário fechado). */
export function lerMes(parametro: string | string[] | undefined): string | undefined {
  return typeof parametro === "string" && FORMATO_DE_MES.test(parametro) ? parametro : undefined;
}

export function somarMeses(mes: string, quantidade: number): string {
  const [ano, numeroDoMes] = mes.split("-").map(Number);
  return new Date(Date.UTC(ano, numeroDoMes - 1 + quantidade, 1)).toISOString().slice(0, 7);
}

/** Semanas (segunda a domingo) que cobrem o mês inteiro, com os dias vizinhos nas pontas. */
export function semanasDoMes(mes: string): string[][] {
  const ultimoDia = somarDias(`${somarMeses(mes, 1)}-01`, -1);
  const primeiraSegunda = diasDaSemanaDe(`${mes}-01`)[0];
  const ultimaSegunda = diasDaSemanaDe(ultimoDia)[0];
  const quantidade = diasEntre(primeiraSegunda, ultimaSegunda) / DIAS_POR_SEMANA + 1;
  return Array.from({ length: quantidade }, (_, i) => diasDaSemanaDe(somarDias(primeiraSegunda, i * DIAS_POR_SEMANA)));
}

function diasEntre(de: string, ate: string): number {
  const MS_POR_DIA = 86_400_000;
  return (Date.parse(ate) - Date.parse(de)) / MS_POR_DIA;
}

/** Quantas consultas caem em cada dia local (AAAA-MM-DD). */
export function contarPorDia(inicios: readonly Date[]): ReadonlyMap<string, number> {
  return inicios.reduce((contagem, inicio) => {
    const dia = diaLocal(inicio);
    return contagem.set(dia, (contagem.get(dia) ?? 0) + 1);
  }, new Map<string, number>());
}

const inicioDoDia = (dia: string): Date => deLocalParaUtc(dia, "00:00");
const ULTIMO_MINUTO = "23:59";

/** Dias locais que um intervalo toca; o fim é exclusivo (até 0h do dia seguinte não conta). */
function diasDoIntervalo(intervalo: Intervalo): string[] {
  const primeiro = diaLocal(intervalo.startsAt);
  const ultimo = diaLocal(new Date(intervalo.endsAt.getTime() - 1));
  return Array.from({ length: diasEntre(primeiro, ultimo) + 1 }, (_, i) => somarDias(primeiro, i));
}

/** Pedaço de cada suspensão que cai em cada dia, para marcar o calendário. */
export function suspensoesPorDia(suspensoes: readonly Intervalo[]): ReadonlyMap<string, Intervalo[]> {
  return suspensoes
    .flatMap((suspensao) =>
      diasDoIntervalo(suspensao).map((dia) => {
        const inicio = Math.max(suspensao.startsAt.getTime(), inicioDoDia(dia).getTime());
        const fim = Math.min(suspensao.endsAt.getTime(), inicioDoDia(somarDias(dia, 1)).getTime());
        return [dia, { startsAt: new Date(inicio), endsAt: new Date(fim) }] as const;
      }),
    )
    .reduce(
      (porDia, [dia, trecho]) => porDia.set(dia, [...(porDia.get(dia) ?? []), trecho]),
      new Map<string, Intervalo[]>(),
    );
}

const pegaODiaTodo = (dia: string, trecho: Intervalo): boolean =>
  trecho.startsAt <= inicioDoDia(dia) && trecho.endsAt >= deLocalParaUtc(dia, ULTIMO_MINUTO);

/** "atendimento suspenso o dia todo" ou "atendimento suspenso das 8h às 12h e das 14h às 16h". */
export function textoDaSuspensaoNoDia(dia: string, trechos: readonly Intervalo[]): string {
  if (trechos.some((trecho) => pegaODiaTodo(dia, trecho))) return "atendimento suspenso o dia todo";
  const horarios = trechos.map((trecho) => `das ${formatHora(trecho.startsAt)} às ${formatHora(trecho.endsAt)}`);
  return `atendimento suspenso ${horarios.join(" e ")}`;
}

// ---------- Calendário da nova consulta ----------

/** Como cada dia aparece no calendário da nova consulta. */
export type SituacaoDoDia = "marcada" | "avulsa" | "tirada" | "suspensa_na_serie" | "suspensa" | "livre" | "passado";

export type PreviaDoCalendario = {
  hoje: string;
  /** Dias que a repetição gera. */
  padrao: ReadonlySet<string>;
  /** Dias que vão ser enviados: padrão menos os tirados, mais os avulsos. */
  escolhidos: ReadonlySet<string>;
  /** Dias em que o horário escolhido cai num atendimento suspenso. */
  suspensos: ReadonlySet<string>;
};

function situacaoDeDiaEscolhido(dia: string, previa: PreviaDoCalendario): SituacaoDoDia {
  if (previa.suspensos.has(dia)) return "suspensa_na_serie";
  return previa.padrao.has(dia) ? "marcada" : "avulsa";
}

export function situacaoNoCalendario(dia: string, previa: PreviaDoCalendario): SituacaoDoDia {
  if (previa.escolhidos.has(dia)) return situacaoDeDiaEscolhido(dia, previa);
  if (previa.suspensos.has(dia)) return "suspensa";
  if (previa.padrao.has(dia)) return "tirada";
  return dia < previa.hoje ? "passado" : "livre";
}

/**
 * Dias em que uma consulta no horário escolhido encostaria numa suspensão. Olha também o dia
 * anterior a cada suspensão: uma consulta às 23h30 avança sobre o dia seguinte.
 */
export function diasSuspensosNoHorario(
  suspensoes: readonly Intervalo[],
  horario: { hora: string; duracaoMin: number },
): ReadonlySet<string> {
  const candidatos = [...suspensoesPorDia(suspensoes).keys()].flatMap((dia) => [somarDias(dia, -1), dia]);
  return new Set(candidatos.filter((dia) => caiNaSuspensao(suspensoes, { dia, ...horario })));
}

function caiNaSuspensao(suspensoes: readonly Intervalo[], consulta: { dia: string; hora: string; duracaoMin: number }): boolean {
  const intervalo = intervaloNoDia(consulta.dia, consulta.hora, consulta.duracaoMin);
  return suspensoes.some((suspensao) => sobrepoe(intervalo, suspensao));
}

/** Como diasSuspensosNoHorario, mas os dias com horário próprio são olhados no horário deles. */
export function diasSuspensosComHorarios(
  suspensoes: readonly Intervalo[],
  horario: { hora: string; duracaoMin: number; horaDoDia: ReadonlyMap<string, string> },
): ReadonlySet<string> {
  const { duracaoMin, horaDoDia } = horario;
  const noHorarioGeral = [...diasSuspensosNoHorario(suspensoes, horario)].filter((dia) => !horaDoDia.has(dia));
  const noHorarioProprio = [...horaDoDia]
    .filter(([dia, hora]) => caiNaSuspensao(suspensoes, { dia, hora, duracaoMin }))
    .map(([dia]) => dia);
  return new Set([...noHorarioGeral, ...noHorarioProprio]);
}
