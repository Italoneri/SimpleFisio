import { deLocalParaUtc, diaDaSemana, diaLocal, formatDiaEMes, formatHora, somarDias, somarMinutos } from "@/lib/datas";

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

export const sobrepoe = (a: Intervalo, b: Intervalo): boolean => a.startsAt < b.endsAt && b.startsAt < a.endsAt;

/** Consulta que começa no dia (AAAA-MM-DD) e hora (HH:mm) de São Paulo. */
export function intervaloNoDia(dia: string, hora: string, duracaoMin: number): Intervalo {
  const startsAt = deLocalParaUtc(dia, hora);
  return { startsAt, endsAt: somarMinutos(startsAt, duracaoMin) };
}

/** Dias (AAAA-MM-DD) de uma série semanal, contados a partir do primeiro dia. */
export function diasDaRecorrencia(regra: Pick<RegraDeRecorrencia, "primeiroDia" | "diasDaSemana" | "semanas">): string[] {
  const totalDeDias = regra.semanas * DIAS_POR_SEMANA;
  return Array.from({ length: totalDeDias }, (_, i) => somarDias(regra.primeiroDia, i)).filter((dia) =>
    regra.diasDaSemana.includes(diaDaSemana(dia)),
  );
}

/** Dias que a repetição gera, ou só o primeiro dia quando nenhum dia da semana foi marcado. */
export function diasDoPadrao(regra: Pick<RegraDeRecorrencia, "primeiroDia" | "diasDaSemana" | "semanas">): string[] {
  return regra.diasDaSemana.length > 0 ? diasDaRecorrencia(regra) : [regra.primeiroDia];
}

/** Datas de uma série ("toda terça e quinta às 14h por 8 semanas"), contadas a partir do primeiro dia. */
export function expandirRecorrencia(regra: RegraDeRecorrencia): Intervalo[] {
  return diasDaRecorrencia(regra).map((dia) => intervaloNoDia(dia, regra.hora, regra.duracaoMin));
}

export type SelecaoDeDias = {
  /** Dias que a repetição gera, ou só o primeiro dia quando não há repetição. */
  padrao: readonly string[];
  /** Dias do padrão que a recepção tirou no calendário. */
  desmarcadas: readonly string[];
  /** Dias fora do padrão que a recepção acrescentou no calendário. */
  extras: readonly string[];
};

/** Dias em que a consulta será marcada: o padrão, menos os tirados, mais os avulsos, em ordem. */
export function diasEscolhidos(selecao: SelecaoDeDias): string[] {
  const tirados = new Set(selecao.desmarcadas);
  const escolhidos = new Set([...selecao.padrao.filter((dia) => !tirados.has(dia)), ...selecao.extras]);
  return [...escolhidos].sort();
}

/** "a", "a e b", "a, b e c". */
function listar(itens: string[]): string {
  if (itens.length <= 1) return itens.join("");
  return `${itens.slice(0, -1).join(", ")} e ${itens.at(-1)}`;
}

const listarDias = (diasDaSemana: number[]): string =>
  listar([...diasDaSemana].sort((a, b) => a - b).map((dia) => NOME_DO_DIA[dia]));

const listarDatas = (datas: readonly Date[]): string => listar(datas.map(formatDiaEMes));

export type ResumoDaSerie = {
  diasDaSemana: number[];
  primeira: Date;
  ultima: Date;
  /** Datas do padrão que ficaram de fora: atendimento suspenso ou tiradas pela recepção. */
  puladas?: Date[];
  /** Datas avulsas, fora do padrão semanal. */
  extras?: Date[];
};

/** ", menos 2 de dezembro": só as que caem dentro do período, senão o paciente estranharia a data. */
function menos(serie: ResumoDaSerie): string {
  const dentro = (serie.puladas ?? []).filter((data) => data > serie.primeira && data < serie.ultima);
  return dentro.length > 0 ? `, menos ${listarDatas(dentro)}` : "";
}

/** ", e também em 10 de dezembro". */
function eTambem(serie: ResumoDaSerie): string {
  const extras = serie.extras ?? [];
  return extras.length > 0 ? `, e também em ${listarDatas(extras)}` : "";
}

/** Texto do aviso de série. Não cita profissional nem tratamento (mínimo de dados). */
export function resumoDaSerie(serie: ResumoDaSerie): string {
  const dias = listarDias(serie.diasDaSemana);
  const periodo = `de ${formatDiaEMes(serie.primeira)} a ${formatDiaEMes(serie.ultima)}`;
  return `toda ${dias} às ${formatHora(serie.primeira)}, ${periodo}${menos(serie)}${eTambem(serie)}`;
}

/** Texto do aviso quando as datas não seguem um padrão semanal: "em 2 de dezembro e 9 de dezembro, às 14h". */
export function resumoDeDatasAvulsas(datas: readonly Date[]): string {
  const primeira = datas.at(0);
  return primeira ? `em ${listarDatas(datas)}, às ${formatHora(primeira)}` : "";
}

export type SerieMarcada = {
  diasDaSemana: number[];
  primeiroDia: string;
  semanas: number;
  hora: string;
  /** Inícios das consultas gravadas. */
  marcadas: readonly Date[];
  /** Inícios pulados por atendimento suspenso. */
  suspensas: readonly Date[];
  /** Dias do padrão tirados pela recepção (AAAA-MM-DD). */
  desmarcadas: readonly string[];
};

const porInicio = (a: Date, b: Date): number => a.getTime() - b.getTime();

/** Resumo do aviso ao paciente, só com o que ainda vai acontecer; null quando tudo já passou. */
export function resumoDoAvisoDaSerie(serie: SerieMarcada, agora: Date): string | null {
  const futuras = serie.marcadas.filter((inicio) => inicio > agora);
  const padrao = new Set(serie.diasDaSemana.length > 0 ? diasDaRecorrencia(serie) : []);
  const doPadrao = futuras.filter((inicio) => padrao.has(diaLocal(inicio)));
  const primeira = doPadrao.at(0);
  const ultima = doPadrao.at(-1);
  if (!primeira || !ultima) return futuras.length > 0 ? resumoDeDatasAvulsas(futuras) : null;

  const desmarcadas = serie.desmarcadas.map((dia) => deLocalParaUtc(dia, serie.hora));
  return resumoDaSerie({
    diasDaSemana: serie.diasDaSemana,
    primeira,
    ultima,
    puladas: [...serie.suspensas, ...desmarcadas].sort(porInicio),
    extras: futuras.filter((inicio) => !padrao.has(diaLocal(inicio))),
  });
}
