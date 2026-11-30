import type { AppointmentStatus, FeedbackTopic, PatientResponse } from "@/generated/prisma/client";
import { somarMinutos } from "@/lib/datas";

export const JANELA_DA_AVALIACAO_DIAS = 7;
export const LIMITE_DO_COMENTARIO = 500;
export const MESES_DO_COMENTARIO = 12;

const MINUTOS_POR_DIA = 24 * 60;
const STATUS_AVALIAVEIS: readonly AppointmentStatus[] = ["AGENDADA", "CONFIRMADA", "REALIZADA"];

export type Nota = 1 | 2 | 3 | 4 | 5;

export const NOTAS: readonly Nota[] = [5, 4, 3, 2, 1];

export function ehNota(n: number | null): n is Nota {
  return n === 1 || n === 2 || n === 3 || n === 4 || n === 5;
}

export const NOME_DA_NOTA: Record<Nota, string> = {
  5: "Muito boa",
  4: "Boa",
  3: "Mais ou menos",
  2: "Ruim",
  1: "Muito ruim",
};

export function rotuloDaNota(nota: Nota): string {
  return `${nota} ${nota === 1 ? "estrela" : "estrelas"}: ${NOME_DA_NOTA[nota]}`;
}

export const TEMAS: readonly FeedbackTopic[] = [
  "HORARIO_E_ESPERA",
  "ATENDIMENTO",
  "RECEPCAO",
  "ORIENTACOES",
  "ACESSO",
  "OUTRO",
];

export const ROTULO_DO_TEMA: Record<FeedbackTopic, string> = {
  HORARIO_E_ESPERA: "Horário e espera",
  ATENDIMENTO: "Atendimento",
  RECEPCAO: "Recepção",
  ORIENTACOES: "Orientações e exercícios",
  ACESSO: "Acesso ao prédio",
  OUTRO: "Outro assunto",
};

/** Comentários criados antes disto perdem o texto: 12 meses de calendário antes de `agora`, em UTC. */
export function limiteDosComentariosAntigos(agora: Date): Date {
  const limite = new Date(agora);
  limite.setUTCMonth(limite.getUTCMonth() - MESES_DO_COMENTARIO);
  return limite;
}

export type Pessoa = { tipo: "PACIENTE" } | { tipo: "RESPONSAVEL"; guardianId: string };

/** O celular verificado da sessão diz quem está respondendo; o do paciente vale antes dos responsáveis. */
export function quemResponde(
  paciente: { phone: string | null },
  guardians: readonly { id: string; phone: string }[],
  verifiedPhone: string,
): Pessoa | null {
  if (paciente.phone === verifiedPhone) return { tipo: "PACIENTE" };
  const responsavel = guardians.find((g) => g.phone === verifiedPhone);
  return responsavel ? { tipo: "RESPONSAVEL", guardianId: responsavel.id } : null;
}

export const chaveDaPessoa = (pessoa: Pessoa): string =>
  pessoa.tipo === "PACIENTE" ? "paciente" : pessoa.guardianId;

export type ConsultaAvaliavel = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  status: AppointmentStatus;
  patientResponse: PatientResponse | null;
};

export type RespostaDaPessoa = { appointmentId: string; createdAt: Date };

export const inicioDaJanela = (agora: Date): Date => somarMinutos(agora, -JANELA_DA_AVALIACAO_DIAS * MINUTOS_POR_DIA);

export function podeSerAvaliada(
  consulta: ConsultaAvaliavel,
  respostas: readonly RespostaDaPessoa[],
  agora: Date,
): boolean {
  return (
    consulta.endsAt <= agora &&
    consulta.endsAt > inicioDaJanela(agora) &&
    STATUS_AVALIAVEIS.includes(consulta.status) &&
    consulta.patientResponse !== "NAO_VAI" &&
    !respostas.some((r) => r.appointmentId === consulta.id)
  );
}

/** No máximo uma pergunta por semana: qualquer resposta recente, nota ou dispensa, segura a próxima. */
export function consultaParaAvaliar<C extends ConsultaAvaliavel>(
  consultas: readonly C[],
  respostas: readonly RespostaDaPessoa[],
  agora: Date,
): C | null {
  const limite = inicioDaJanela(agora);
  if (respostas.some((r) => r.createdAt > limite)) return null;
  const candidatas = consultas.filter((c) => podeSerAvaliada(c, respostas, agora));
  return candidatas.reduce<C | null>((melhor, c) => (melhor && melhor.endsAt >= c.endsAt ? melhor : c), null);
}

export function normalizarComentario(texto: string): string | null {
  const limpo = texto.replace(/\r\n/g, "\n").trim();
  return limpo === "" ? null : limpo;
}
