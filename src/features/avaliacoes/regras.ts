import { lerTexto } from "@/features/agenda/periodo";
import type { AppointmentStatus, FeedbackRespondent, FeedbackTopic, PatientResponse } from "@/generated/prisma/client";
import { deLocalParaUtc, diaLocal, somarDias, somarMinutos } from "@/lib/datas";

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

/** "Mais ou menos" para baixo: a tela seguinte pede desculpas e oferece a ligação. */
export const ehNotaBaixa = (nota: Nota): boolean => nota <= 3;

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

/** Até 7 dias depois do fim, sem falta, cancelamento ou aviso de "não vou". Não olha se já foi respondida. */
export function dentroDoPrazo(consulta: ConsultaAvaliavel, agora: Date): boolean {
  return (
    consulta.endsAt <= agora &&
    consulta.endsAt > inicioDaJanela(agora) &&
    STATUS_AVALIAVEIS.includes(consulta.status) &&
    consulta.patientResponse !== "NAO_VAI"
  );
}

export function podeSerAvaliada(
  consulta: ConsultaAvaliavel,
  respostas: readonly RespostaDaPessoa[],
  agora: Date,
): boolean {
  return dentroDoPrazo(consulta, agora) && !respostas.some((r) => r.appointmentId === consulta.id);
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

const DIAS_DO_PERIODO = 30;
const FORMATO_DE_DIA = /^\d{4}-\d{2}-\d{2}$/;

export type PeriodoDasAvaliacoes = {
  /** Primeiro dia, AAAA-MM-DD, inclusive. */
  desde: string;
  /** Último dia, AAAA-MM-DD, inclusive. */
  ate: string;
  /** Meia-noite local do primeiro dia, em UTC. */
  inicio: Date;
  /** Meia-noite local do dia seguinte ao último, em UTC (exclusivo). */
  fim: Date;
};

/** Dia vindo da URL, ou `undefined` se faltar ou for impossível, como 2026-13-45. */
function diaValido(parametro: string | string[] | undefined): string | undefined {
  const dia = lerTexto(parametro);
  if (dia === undefined || !FORMATO_DE_DIA.test(dia)) return undefined;
  return somarDias(dia, 0) === dia ? dia : undefined;
}

/** Padrão: os últimos 30 dias contando hoje. Dia inválido cai no padrão do campo; `desde` depois de `ate` troca os dois. */
export function lerPeriodoDasAvaliacoes(
  desde: string | string[] | undefined,
  ate: string | string[] | undefined,
  agora: Date,
): PeriodoDasAvaliacoes {
  const hoje = diaLocal(agora);
  const um = diaValido(desde) ?? somarDias(hoje, 1 - DIAS_DO_PERIODO);
  const outro = diaValido(ate) ?? hoje;
  const [primeiro, ultimo] = um <= outro ? [um, outro] : [outro, um];
  return {
    desde: primeiro,
    ate: ultimo,
    inicio: deLocalParaUtc(primeiro, "00:00"),
    fim: deLocalParaUtc(somarDias(ultimo, 1), "00:00"),
  };
}

export type NotaDoResumo = { rating: Nota; respondent: FeedbackRespondent; topics: FeedbackTopic[] };

export type Resumo = {
  total: number;
  media: number | null;
  mediaPacientes: number | null;
  mediaResponsaveis: number | null;
  distribuicao: { nota: Nota; quantidade: number }[];
  /** Notas 4 e 5: a pergunta foi "O que foi bom?". */
  temasEmNotasBoas: ContagemDeTema[];
  /** Notas 1 a 3: a pergunta foi "O que podemos melhorar?". */
  temasEmNotasBaixas: ContagemDeTema[];
};

export type ContagemDeTema = { tema: FeedbackTopic; quantidade: number };

const mediaDe = (notas: readonly NotaDoResumo[]): number | null =>
  notas.length === 0 ? null : notas.reduce((soma, n) => soma + n.rating, 0) / notas.length;

/** Do mais marcado ao menos; empate fica na ordem de TEMAS (o sort é estável). */
const contarTemas = (notas: readonly NotaDoResumo[]): ContagemDeTema[] =>
  TEMAS.map((tema) => ({ tema, quantidade: notas.filter((n) => n.topics.includes(tema)).length }))
    .filter((t) => t.quantidade > 0)
    .sort((a, b) => b.quantidade - a.quantidade);

/** Cada linha é uma pessoa: a mesma consulta com duas respostas conta duas notas. */
export function resumirAvaliacoes(notas: readonly NotaDoResumo[]): Resumo {
  return {
    total: notas.length,
    media: mediaDe(notas),
    mediaPacientes: mediaDe(notas.filter((n) => n.respondent === "PACIENTE")),
    mediaResponsaveis: mediaDe(notas.filter((n) => n.respondent === "RESPONSAVEL")),
    distribuicao: NOTAS.map((nota) => ({ nota, quantidade: notas.filter((n) => n.rating === nota).length })),
    temasEmNotasBoas: contarTemas(notas.filter((n) => !ehNotaBaixa(n.rating))),
    temasEmNotasBaixas: contarTemas(notas.filter((n) => ehNotaBaixa(n.rating))),
  };
}

/** 4.62 vira "4,6". */
export const formatarMedia = (media: number): string => (Math.round(media * 10) / 10).toFixed(1).replace(".", ",");
