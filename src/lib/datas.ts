export const TZ = "America/Sao_Paulo";

const MS_POR_MINUTO = 60_000;

type PartesLocais = {
  ano: number;
  mes: number;
  dia: number;
  hora: number;
  minuto: number;
};

const formatadorDePartes = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const formatadorPorExtenso = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TZ,
  weekday: "long",
  day: "numeric",
  month: "long",
});

function partesLocais(data: Date): PartesLocais {
  const partes = new Map(formatadorDePartes.formatToParts(data).map((p) => [p.type, p.value]));
  const numero = (tipo: Intl.DateTimeFormatPartTypes): number => Number(partes.get(tipo));
  return {
    ano: numero("year"),
    mes: numero("month"),
    dia: numero("day"),
    hora: numero("hour"),
    minuto: numero("minute"),
  };
}

const doisDigitos = (n: number): string => String(n).padStart(2, "0");

/** Dia do calendário em São Paulo, no formato AAAA-MM-DD. */
export function diaLocal(data: Date): string {
  const { ano, mes, dia } = partesLocais(data);
  return `${ano}-${doisDigitos(mes)}-${doisDigitos(dia)}`;
}

/** "14h" ou "14h30". */
export function formatHora(data: Date): string {
  const { hora, minuto } = partesLocais(data);
  return minuto === 0 ? `${hora}h` : `${hora}h${doisDigitos(minuto)}`;
}

/** "Sexta-feira, 20 de novembro" */
export function formatDiaPorExtenso(data: Date): string {
  const partes = new Map(formatadorPorExtenso.formatToParts(data).map((p) => [p.type, p.value]));
  const semana = partes.get("weekday") ?? "";
  const semanaMaiuscula = semana.charAt(0).toUpperCase() + semana.slice(1);
  return `${semanaMaiuscula}, ${partes.get("day")} de ${partes.get("month")}`;
}

/** "Sexta-feira, 20 de novembro, às 14h" */
export function formatDataPorExtenso(data: Date): string {
  return `${formatDiaPorExtenso(data)}, às ${formatHora(data)}`;
}

/** Converte um dia (AAAA-MM-DD) e uma hora (HH:mm) de São Paulo para o instante em UTC. */
export function deLocalParaUtc(dia: string, hora: string): Date {
  const [ano, mes, diaDoMes] = dia.split("-").map(Number);
  const [h, m] = hora.split(":").map(Number);
  const comoSeFosseUtc = Date.UTC(ano, mes - 1, diaDoMes, h, m);
  const local = partesLocais(new Date(comoSeFosseUtc));
  const localComoUtc = Date.UTC(local.ano, local.mes - 1, local.dia, local.hora, local.minuto);
  const deslocamento = localComoUtc - comoSeFosseUtc;
  return new Date(comoSeFosseUtc - deslocamento);
}

export function somarDias(dia: string, quantidade: number): string {
  const [ano, mes, diaDoMes] = dia.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, diaDoMes + quantidade)).toISOString().slice(0, 10);
}

/** 0 = domingo … 6 = sábado, para um dia AAAA-MM-DD. */
export function diaDaSemana(dia: string): number {
  const [ano, mes, diaDoMes] = dia.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1, diaDoMes)).getUTCDay();
}

export function diaRelativo(alvo: Date, agora: Date): "hoje" | "amanhã" | null {
  const hoje = diaLocal(agora);
  const diaAlvo = diaLocal(alvo);
  if (diaAlvo === hoje) return "hoje";
  if (diaAlvo === somarDias(hoje, 1)) return "amanhã";
  return null;
}

export function somarMinutos(data: Date, minutos: number): Date {
  return new Date(data.getTime() + minutos * MS_POR_MINUTO);
}

export function primeiroNome(nome: string): string {
  return nome.trim().split(/\s+/)[0] ?? "";
}

const formatadorDiaEMes = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "numeric", month: "long" });

/** "17 de novembro" */
export function formatDiaEMes(data: Date): string {
  return formatadorDiaEMes.format(data);
}

/** "17 de novembro às 14h30" */
export function formatDiaEHora(data: Date): string {
  return `${formatDiaEMes(data)} às ${formatHora(data)}`;
}

const formatadorCurto = new Intl.DateTimeFormat("pt-BR", {
  timeZone: TZ,
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
});

/** "sex., 20/11" — para telas densas da equipe. */
export function formatDataCurta(data: Date): string {
  return formatadorCurto.format(data);
}

const formatadorDiaMesNumerico = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" });

/** "20/11" */
export function formatDiaMesNumerico(data: Date): string {
  return formatadorDiaMesNumerico.format(data);
}

/** "14:00", no fuso de São Paulo, para campos <input type="time">. */
export function horaLocal(data: Date): string {
  const { hora, minuto } = partesLocais(data);
  return `${doisDigitos(hora)}:${doisDigitos(minuto)}`;
}

const formatadorMesEAno = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, month: "long", year: "numeric" });

/** "Dezembro de 2026", para um mês AAAA-MM. */
export function formatMesEAno(mes: string): string {
  const texto = formatadorMesEAno.format(deLocalParaUtc(`${mes}-01`, "12:00"));
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
