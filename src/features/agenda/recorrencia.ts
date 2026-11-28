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

/** "a", "a e b", "a, b e c". */
function listar(itens: string[]): string {
  if (itens.length <= 1) return itens.join("");
  return `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;
}

const listarDias = (diasDaSemana: number[]): string =>
  listar([...diasDaSemana].sort((a, b) => a - b).map((dia) => NOME_DO_DIA[dia]));

export type ResumoDaSerie = {
  diasDaSemana: number[];
  primeira: Date;
  ultima: Date;
  /** Datas que a série pulou porque a clínica não terá atendimento. */
  puladas?: Date[];
};

/** ", menos 2 de dezembro": só as que caem dentro do período, senão o paciente estranharia a data. */
function menos(serie: ResumoDaSerie): string {
  const dentro = (serie.puladas ?? []).filter((data) => data > serie.primeira && data < serie.ultima);
  return dentro.length > 0 ? `, menos ${listar(dentro.map(formatDiaEMes))}` : "";
}

/** Texto do aviso de série. Não cita profissional nem tratamento (mínimo de dados). */
export function resumoDaSerie(serie: ResumoDaSerie): string {
  const dias = listarDias(serie.diasDaSemana);
  const periodo = `de ${formatDiaEMes(serie.primeira)} a ${formatDiaEMes(serie.ultima)}`;
  return `toda ${dias} às ${formatHora(serie.primeira)}, ${periodo}${menos(serie)}`;
}
