import { deLocalParaUtc, diaDaSemana, diaLocal, somarDias } from "@/lib/datas";

export type Visao = "dia" | "semana";

export type Periodo = {
  inicio: Date;
  fim: Date;
  /** Dias cobertos, AAAA-MM-DD. */
  dias: string[];
  /** Dia a abrir ao voltar ou avançar um período. */
  anterior: string;
  proximo: string;
};

const DIAS_DA_VISAO: Record<Visao, number> = { dia: 1, semana: 7 };
const SEGUNDA = 1;

/** A semana da agenda vai de segunda a domingo. */
function segundaDaSemana(dia: string): string {
  const desdeSegunda = (diaDaSemana(dia) - SEGUNDA + 7) % 7;
  return somarDias(dia, -desdeSegunda);
}

/** Os sete dias (segunda a domingo) da semana em que o dia cai. */
export function diasDaSemanaDe(dia: string): string[] {
  const segunda = segundaDaSemana(dia);
  return Array.from({ length: DIAS_DA_VISAO.semana }, (_, i) => somarDias(segunda, i));
}

export function periodoDaAgenda(dia: string, visao: Visao): Periodo {
  const tamanho = DIAS_DA_VISAO[visao];
  const primeiro = visao === "semana" ? segundaDaSemana(dia) : dia;
  return {
    inicio: deLocalParaUtc(primeiro, "00:00"),
    fim: deLocalParaUtc(somarDias(primeiro, tamanho), "00:00"),
    dias: Array.from({ length: tamanho }, (_, i) => somarDias(primeiro, i)),
    anterior: somarDias(dia, -tamanho),
    proximo: somarDias(dia, tamanho),
  };
}

const FORMATO_DE_DIA = /^\d{4}-\d{2}-\d{2}$/;

/** Dia vindo da URL; qualquer coisa inválida vira hoje. */
export function lerDia(parametro: string | string[] | undefined, agora: Date = new Date()): string {
  const hoje = diaLocal(agora);
  if (typeof parametro !== "string" || !FORMATO_DE_DIA.test(parametro)) return hoje;
  // Recalcular o dia descarta datas impossíveis como 2026-13-45.
  return somarDias(parametro, 0) === parametro ? parametro : hoje;
}

export function lerVisao(parametro: string | string[] | undefined): Visao {
  return parametro === "semana" ? "semana" : "dia";
}

export function lerTexto(parametro: string | string[] | undefined): string | undefined {
  return typeof parametro === "string" && parametro !== "" ? parametro : undefined;
}
