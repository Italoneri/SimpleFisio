import type { Intervalo } from "@/features/agenda/recorrencia";
import { quandoDaSuspensao } from "@/features/suspensao/regras";
import { diaRelativo, formatDataPorExtenso, formatHora, primeiroNome } from "@/lib/datas";
import type { ReminderKind } from "@/generated/prisma/client";
import type { ReminderMessage } from "./canais/tipos";

// Regras dos textos. Valem para qualquer canal:
//  - Curtos e diretos: uma frase só, cabe inteira na notificação. O título já é o nome da clínica.
//    Detalhes, o "ligue para a clínica" e o aviso contra golpes ficam no aplicativo (AvisoSeguranca).
//  - SEM links: golpes costumam usar links. O paciente abre o aplicativo pelo ícone.
//  - Mínimo de dados: primeiro nome, dia e horário. Nada sobre profissional, diagnóstico ou tratamento.
//  - Paciente com responsável: o aviso pode cair no celular do responsável, então fala do paciente
//    em terceira pessoa ("a consulta de Maria").

export type DadosDoTexto = {
  nomeDoPaciente: string;
  clinicName: string;
  /** Início da consulta (avisos de uma consulta só). */
  startsAt?: Date;
  /** Resumo da série ("toda terça e quinta às 14h, de … a …"). */
  resumo?: string;
  agora: Date;
  /** O paciente tem responsável: o texto fala dele em terceira pessoa. */
  terceiraPessoa: boolean;
  /** Aviso de atendimento suspenso: os dias do paciente e quantas consultas dele foram canceladas. */
  suspensao?: { intervalos: readonly Intervalo[]; consultas: number };
};

/** "amanhã às 14h" ou "terça-feira, 24 de novembro, às 14h". */
function quando(dados: DadosDoTexto): string {
  if (!dados.startsAt) return "";
  const relativo = diaRelativo(dados.startsAt, dados.agora);
  if (relativo) return `${relativo} às ${formatHora(dados.startsAt)}`;
  const porExtenso = formatDataPorExtenso(dados.startsAt);
  return porExtenso.charAt(0).toLowerCase() + porExtenso.slice(1);
}

/** "Sem atendimento na quarta-feira, 3 de dezembro, das 8h às 12h." (ou "em 3 e 4 de…"). */
function semAtendimento(dados: DadosDoTexto): string {
  const quandoSuspenso = dados.suspensao?.intervalos.length ? ` ${quandoDaSuspensao(dados.suspensao.intervalos)}` : "";
  return `Sem atendimento${quandoSuspenso}.`;
}

const variasConsultas = (dados: DadosDoTexto): boolean => (dados.suspensao?.consultas ?? 1) > 1;

type Corpo = (dados: DadosDoTexto, nome: string) => string;

const CORPO: Record<ReminderKind, Corpo> = {
  LEMBRETE: (d) => `Lembrete: sua consulta é ${quando(d)}.`,
  CRIADA: (d) => `Consulta marcada: ${quando(d)}.`,
  REMARCADA: (d) => `Sua consulta mudou para ${quando(d)}.`,
  CANCELADA: (d) => `Sua consulta de ${quando(d)} foi cancelada.`,
  SERIE_CRIADA: (d) => `Consultas marcadas: ${d.resumo ?? ""}.`,
  SERIE_CANCELADA: (d) => `Suas consultas ${d.resumo ?? ""} foram canceladas.`,
  ATENDIMENTO_SUSPENSO: (d) =>
    `${semAtendimento(d)} ${variasConsultas(d) ? "Suas consultas foram canceladas." : "Sua consulta foi cancelada."}`,
};

const CORPO_TERCEIRA_PESSOA: Record<ReminderKind, Corpo> = {
  LEMBRETE: (d, nome) => `Lembrete: a consulta de ${nome} é ${quando(d)}.`,
  CRIADA: (d, nome) => `Consulta de ${nome} marcada: ${quando(d)}.`,
  REMARCADA: (d, nome) => `A consulta de ${nome} mudou para ${quando(d)}.`,
  CANCELADA: (d, nome) => `A consulta de ${nome} de ${quando(d)} foi cancelada.`,
  SERIE_CRIADA: (d, nome) => `Consultas de ${nome} marcadas: ${d.resumo ?? ""}.`,
  SERIE_CANCELADA: (d, nome) => `As consultas de ${nome} ${d.resumo ?? ""} foram canceladas.`,
  ATENDIMENTO_SUSPENSO: (d, nome) =>
    `${semAtendimento(d)} ${variasConsultas(d) ? `As consultas de ${nome} foram canceladas.` : `A consulta de ${nome} foi cancelada.`}`,
};

export function montarTexto(kind: ReminderKind, dados: DadosDoTexto): ReminderMessage {
  const nome = primeiroNome(dados.nomeDoPaciente);
  const body = dados.terceiraPessoa ? CORPO_TERCEIRA_PESSOA[kind](dados, nome) : CORPO[kind](dados, nome);
  return { title: dados.clinicName, body };
}
