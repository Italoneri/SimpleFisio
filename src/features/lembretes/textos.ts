import type { Intervalo } from "@/features/agenda/recorrencia";
import { quandoDaSuspensao } from "@/features/suspensao/regras";
import { diaRelativo, formatDataPorExtenso, primeiroNome } from "@/lib/datas";
import type { ReminderKind } from "@/generated/prisma/client";
import type { ReminderMessage } from "./canais/tipos";

// Regras dos textos, pensadas contra golpes (RF02). Valem para qualquer canal:
//  - SEM links: golpes costumam usar links. O paciente abre o aplicativo pelo ícone.
//  - Mínimo de dados: primeiro nome, dia, horário e nome da clínica. Nada sobre profissional,
//    diagnóstico ou tratamento.
//  - Sempre terminar com o aviso de que a clínica não pede dinheiro, Pix ou senhas.
//  - Paciente com responsável: o aviso pode cair no celular do responsável, então fala do paciente
//    em terceira pessoa ("a consulta de Maria"), sem "Olá".

export const FINAL_CONTRA_GOLPES =
  "Para ver os detalhes, abra o aplicativo pelo ícone na tela do seu celular. " +
  "A clínica nunca pede dinheiro, Pix ou senhas.";

const LIGUE_PARA_REMARCAR = "Para marcar outro dia, ligue para a clínica.";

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

/** "amanhã, sexta-feira, 20 de novembro, às 14h" */
function quando(dados: DadosDoTexto): string {
  if (!dados.startsAt) return "";
  const porExtenso = formatDataPorExtenso(dados.startsAt);
  const minusculo = porExtenso.charAt(0).toLowerCase() + porExtenso.slice(1);
  const relativo = diaRelativo(dados.startsAt, dados.agora);
  return relativo ? `${relativo}, ${minusculo}` : minusculo;
}

/** "A {clínica} não terá atendimento na quarta-feira, 3 de dezembro, das 8h às 12h" (ou "em 3 e 4 de…"). */
function semAtendimento(dados: DadosDoTexto): string {
  const quandoSuspenso = dados.suspensao?.intervalos.length ? ` ${quandoDaSuspensao(dados.suspensao.intervalos)}` : "";
  return `A ${dados.clinicName} não terá atendimento${quandoSuspenso}.`;
}

const variasConsultas = (dados: DadosDoTexto): boolean => (dados.suspensao?.consultas ?? 1) > 1;

type Corpo = (dados: DadosDoTexto, nome: string) => string;

const CORPO: Record<ReminderKind, Corpo> = {
  LEMBRETE: (d) => `Lembrete da ${d.clinicName}: você tem consulta ${quando(d)}.`,
  CRIADA: (d) => `A ${d.clinicName} marcou uma consulta para você: ${quando(d)}.`,
  REMARCADA: (d) => `A ${d.clinicName} mudou o dia da sua consulta. Agora ela é ${quando(d)}.`,
  CANCELADA: (d) => `A ${d.clinicName} cancelou sua consulta de ${quando(d)}. ${LIGUE_PARA_REMARCAR}`,
  SERIE_CRIADA: (d) => `A ${d.clinicName} marcou suas consultas: ${d.resumo ?? ""}.`,
  SERIE_CANCELADA: (d) => `A ${d.clinicName} cancelou suas consultas ${d.resumo ?? ""}. ${LIGUE_PARA_REMARCAR}`,
  ATENDIMENTO_SUSPENSO: (d) =>
    `${semAtendimento(d)} ${variasConsultas(d) ? "Suas consultas foram canceladas." : "Sua consulta foi cancelada."} ${LIGUE_PARA_REMARCAR}`,
};

const CORPO_TERCEIRA_PESSOA: Record<ReminderKind, Corpo> = {
  LEMBRETE: (d, nome) => `Lembrete da ${d.clinicName}: a consulta de ${nome} é ${quando(d)}.`,
  CRIADA: (d, nome) => `A ${d.clinicName} marcou uma consulta para ${nome}: ${quando(d)}.`,
  REMARCADA: (d, nome) => `A ${d.clinicName} mudou o dia da consulta de ${nome}. Agora ela é ${quando(d)}.`,
  CANCELADA: (d, nome) => `A ${d.clinicName} cancelou a consulta de ${nome} de ${quando(d)}. ${LIGUE_PARA_REMARCAR}`,
  SERIE_CRIADA: (d, nome) => `A ${d.clinicName} marcou as consultas de ${nome}: ${d.resumo ?? ""}.`,
  SERIE_CANCELADA: (d, nome) =>
    `A ${d.clinicName} cancelou as consultas de ${nome} ${d.resumo ?? ""}. ${LIGUE_PARA_REMARCAR}`,
  ATENDIMENTO_SUSPENSO: (d, nome) =>
    `${semAtendimento(d)} ${variasConsultas(d) ? `As consultas de ${nome} foram canceladas.` : `A consulta de ${nome} foi cancelada.`} ${LIGUE_PARA_REMARCAR}`,
};

export function montarTexto(kind: ReminderKind, dados: DadosDoTexto): ReminderMessage {
  const nome = primeiroNome(dados.nomeDoPaciente);
  const corpo = dados.terceiraPessoa
    ? CORPO_TERCEIRA_PESSOA[kind](dados, nome)
    : `Olá, ${nome}. ${CORPO[kind](dados, nome)}`;
  return { title: dados.clinicName, body: `${corpo} ${FINAL_CONTRA_GOLPES}` };
}
