import { deLocalParaUtc, diaDaSemana, formatDiaEMes, formatHora, somarDias, somarMinutos } from "@/lib/datas";

export type Intervalo = { startsAt: Date; endsAt: Date };

export type RegraDeRecorrencia = {
  /** Primeiro dia possível, AAAA-MM-DD. */
  primeiroDia: string;
  /** 0 = domingo … 6 = sábado. */
  diasDaSemana: number[];
  /** HH:mm no horário de São Paulo. */
  hora: string;
  semanas: number;
  duracaoMin: number;
};

const DIAS_POR_SEMANA = 7;
const NOME_DO_DIA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Datas de uma série ("toda terça e quinta às 14h por 8 semanas"), contadas a partir do primeiro dia. */
export function expandirRecorrencia(regra: RegraDeRecorrencia): Intervalo[] {
  const totalDeDias = regra.semanas * DIAS_POR_SEMANA;
  return Array.from({ length: totalDeDias }, (_, i) => somarDias(regra.primeiroDia, i))
    .filter((dia) => regra.diasDaSemana.includes(diaDaSemana(dia)))
    .map((dia) => {
      const startsAt = deLocalParaUtc(dia, regra.hora);
      return { startsAt, endsAt: somarMinutos(startsAt, regra.duracaoMin) };
    });
}

function listarDias(diasDaSemana: number[]): string {
  const nomes = [...diasDaSemana].sort((a, b) => a - b).map((dia) => NOME_DO_DIA[dia]);
  if (nomes.length <= 1) return nomes.join("");
  return `${nomes.slice(0, -1).join(", ")} e ${nomes.at(-1)}`;
}

/** Texto do aviso de série. Não cita profissional nem tratamento (mínimo de dados). */
export function resumoDaSerie(serie: { diasDaSemana: number[]; primeira: Date; ultima: Date }): string {
  const dias = listarDias(serie.diasDaSemana);
  const periodo = `de ${formatDiaEMes(serie.primeira)} a ${formatDiaEMes(serie.ultima)}`;
  return `toda ${dias} às ${formatHora(serie.primeira)}, ${periodo}`;
}
