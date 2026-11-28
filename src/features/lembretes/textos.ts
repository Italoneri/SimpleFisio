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
};

/** "amanhã, sexta-feira, 20 de novembro, às 14h" */
function quando(dados: DadosDoTexto): string {
  if (!dados.startsAt) return "";
  const porExtenso = formatDataPorExtenso(dados.startsAt);
  const minusculo = porExtenso.charAt(0).toLowerCase() + porExtenso.slice(1);
  const relativo = diaRelativo(dados.startsAt, dados.agora);
  return relativo ? `${relativo}, ${minusculo}` : minusculo;
}

type Corpo = (dados: DadosDoTexto, nome: string) => string;

const CORPO: Record<ReminderKind, Corpo> = {
  LEMBRETE: (d) => `Lembrete da ${d.clinicName}: você tem consulta ${quando(d)}.`,
  CRIADA: (d) => `A ${d.clinicName} marcou uma consulta para você: ${quando(d)}.`,
  REMARCADA: (d) => `A ${d.clinicName} mudou o dia da sua consulta. Agora ela é ${quando(d)}.`,
  CANCELADA: (d) => `A ${d.clinicName} cancelou sua consulta de ${quando(d)}. ${LIGUE_PARA_REMARCAR}`,
  SERIE_CRIADA: (d) => `A ${d.clinicName} marcou suas consultas: ${d.resumo ?? ""}.`,
  SERIE_CANCELADA: (d) => `A ${d.clinicName} cancelou suas consultas ${d.resumo ?? ""}. ${LIGUE_PARA_REMARCAR}`,
};

const CORPO_TERCEIRA_PESSOA: Record<ReminderKind, Corpo> = {
  LEMBRETE: (d, nome) => `Lembrete da ${d.clinicName}: a consulta de ${nome} é ${quando(d)}.`,
  CRIADA: (d, nome) => `A ${d.clinicName} marcou uma consulta para ${nome}: ${quando(d)}.`,
  REMARCADA: (d, nome) => `A ${d.clinicName} mudou o dia da consulta de ${nome}. Agora ela é ${quando(d)}.`,
  CANCELADA: (d, nome) => `A ${d.clinicName} cancelou a consulta de ${nome} de ${quando(d)}. ${LIGUE_PARA_REMARCAR}`,
  SERIE_CRIADA: (d, nome) => `A ${d.clinicName} marcou as consultas de ${nome}: ${d.resumo ?? ""}.`,
  SERIE_CANCELADA: (d, nome) =>
    `A ${d.clinicName} cancelou as consultas de ${nome} ${d.resumo ?? ""}. ${LIGUE_PARA_REMARCAR}`,
};

export function montarTexto(kind: ReminderKind, dados: DadosDoTexto): ReminderMessage {
  const nome = primeiroNome(dados.nomeDoPaciente);
  const corpo = dados.terceiraPessoa
    ? CORPO_TERCEIRA_PESSOA[kind](dados, nome)
    : `Olá, ${nome}. ${CORPO[kind](dados, nome)}`;
  return { title: dados.clinicName, body: `${corpo} ${FINAL_CONTRA_GOLPES}` };
}
