import type { Intervalo } from "@/features/agenda/recorrencia";
import { deLocalParaUtc, diaLocal, formatDataPorExtenso, formatDiaPorExtenso, formatHora, horaLocal, somarDias } from "@/lib/datas";
import { err, ok, type Result } from "@/lib/result";
import type { ReminderStatus } from "@/generated/prisma/client";

// Regras puras da suspensão de atendimento: intervalo, textos e situação de cada aviso.

export type AtalhoDeHorario = { rotulo: string; das: string; as: string };

const DIA_TODO: AtalhoDeHorario = { rotulo: "Dia todo", das: "00:00", as: "23:59" };

/**
 * Atalhos do formulário. Manhã, Tarde e Noite dependem dos horários que a clínica ainda vai
 * informar: quando vierem, basta acrescentá-los aqui.
 */
export const ATALHOS_DE_HORARIO: readonly AtalhoDeHorario[] = [DIA_TODO];

export type ErroDeIntervalo = "formato" | "fim_antes_do_inicio" | "ja_passou";

export const MENSAGEM_DO_INTERVALO: Record<ErroDeIntervalo, string> = {
  formato: "Escolha o dia e os horários de início e de fim.",
  fim_antes_do_inicio: "O horário de fim precisa ser depois do horário de início.",
  ja_passou: "Este horário já passou. Escolha um horário que ainda não terminou.",
};

export type EntradaDoIntervalo = { dia: string; das: string; as: string };

const FORMATO_DE_DIA = /^\d{4}-\d{2}-\d{2}$/;
const FORMATO_DE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Recalcular o dia descarta datas impossíveis como 2026-13-45. */
const diaValido = (dia: string): boolean => FORMATO_DE_DIA.test(dia) && somarDias(dia, 0) === dia;

/** Dia, "Das" e "Às" da recepção. O mesmo dia vale para os dois horários. */
export function validarIntervalo(entrada: EntradaDoIntervalo, agora: Date): Result<Intervalo, ErroDeIntervalo> {
  const formatoCerto = diaValido(entrada.dia) && FORMATO_DE_HORA.test(entrada.das) && FORMATO_DE_HORA.test(entrada.as);
  if (!formatoCerto) return err("formato");

  const intervalo = { startsAt: deLocalParaUtc(entrada.dia, entrada.das), endsAt: deLocalParaUtc(entrada.dia, entrada.as) };
  if (intervalo.endsAt <= intervalo.startsAt) return err("fim_antes_do_inicio");
  if (intervalo.endsAt <= agora) return err("ja_passou");
  return ok(intervalo);
}

/** Campos do formulário a partir de uma suspensão já gravada. */
export function entradaDoIntervalo(intervalo: Intervalo): EntradaDoIntervalo {
  return { dia: diaLocal(intervalo.startsAt), das: horaLocal(intervalo.startsAt), as: horaLocal(intervalo.endsAt) };
}

export function ehDiaTodo(intervalo: Intervalo): boolean {
  const { dia, das, as } = entradaDoIntervalo(intervalo);
  return dia === diaLocal(intervalo.endsAt) && das === DIA_TODO.das && as === DIA_TODO.as;
}

const minusculaInicial = (texto: string): string => texto.charAt(0).toLowerCase() + texto.slice(1);

/** "quarta-feira, 3 de dezembro" ou "sábado, 6 de dezembro". */
const diaPorExtenso = (data: Date): string => minusculaInicial(formatDiaPorExtenso(data));

/** "no sábado" e "no domingo", "na" para os outros dias. */
const comArtigo = (dia: string): string => (/^(sábado|domingo)/.test(dia) ? `no ${dia}` : `na ${dia}`);

/** "na quarta-feira, 3 de dezembro" (dia todo) ou "na quarta-feira, 3 de dezembro, das 8h às 12h". */
export function quandoDaSuspensao(intervalo: Intervalo): string {
  const dia = comArtigo(diaPorExtenso(intervalo.startsAt));
  if (ehDiaTodo(intervalo)) return dia;
  return `${dia}, das ${formatHora(intervalo.startsAt)} às ${formatHora(intervalo.endsAt)}`;
}

/** "Quarta-feira, 3 de dezembro, das 8h às 12h", para as telas da equipe. */
export function descreverSuspensao(intervalo: Intervalo): string {
  const dia = formatDiaPorExtenso(intervalo.startsAt);
  return ehDiaTodo(intervalo)
    ? `${dia}, o dia todo`
    : `${dia}, das ${formatHora(intervalo.startsAt)} às ${formatHora(intervalo.endsAt)}`;
}

const LIGUE_PARA_REMARCAR = "Para marcar outro dia, ligue para a clínica.";

/**
 * Recado no Início para cada consulta cancelada por uma suspensão. `nomeDoPaciente` só vem quando
 * quem abriu o aplicativo é um responsável: aí o texto fala do paciente em terceira pessoa.
 */
export function textoDoRecado(startsAt: Date, nomeDoPaciente: string | null): string {
  const quando = minusculaInicial(formatDataPorExtenso(startsAt));
  const consulta = nomeDoPaciente ? `A consulta de ${nomeDoPaciente} de ${quando}` : `Sua consulta de ${quando}`;
  return `${consulta} foi cancelada porque a clínica não terá atendimento. ${LIGUE_PARA_REMARCAR}`;
}

// ---------- Situação de cada aviso na tela da recepção ----------

export type SituacaoDoAviso = "precisa_ligar" | "enviando" | "enviado" | "ciente" | "avisado_por_telefone" | "nao_enviado";

/** Ordem das listas na tela: primeiro quem a recepção precisa ligar. */
export const ORDEM_DAS_SITUACOES: readonly SituacaoDoAviso[] = [
  "precisa_ligar",
  "enviando",
  "enviado",
  "ciente",
  "avisado_por_telefone",
  "nao_enviado",
];

const SITUACAO_DO_ENVIO: Record<ReminderStatus, SituacaoDoAviso> = {
  SEM_DESTINO: "precisa_ligar",
  FALHOU: "precisa_ligar",
  PENDENTE: "enviando",
  ENVIANDO: "enviando",
  ENVIADO: "enviado",
  IGNORADO: "nao_enviado",
};

export type EstadoDoAviso = { status: ReminderStatus; seenAt: Date | null; calledAt: Date | null };

/** Cada paciente cai em uma lista só: quem viu o recado viu, mesmo que o envio tenha falhado. */
export function situacaoDoAviso(aviso: EstadoDoAviso): SituacaoDoAviso {
  if (aviso.seenAt) return "ciente";
  if (aviso.calledAt) return "avisado_por_telefone";
  return SITUACAO_DO_ENVIO[aviso.status];
}
