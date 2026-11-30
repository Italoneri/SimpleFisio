import { diaLocal, somarDias } from "@/lib/datas";
import { diasDaSemanaDe } from "./periodo";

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
