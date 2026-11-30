import { listar, sobrepoe, type Intervalo } from "@/features/agenda/recorrencia";
import {
  deLocalParaUtc,
  diaLocal,
  formatDataPorExtenso,
  formatDiaEMes,
  formatDiaPorExtenso,
  formatHora,
  horaLocal,
  somarDias,
} from "@/lib/datas";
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

export type ErroDeIntervalo = "sem_dias" | "dias_demais" | "formato" | "fim_antes_do_inicio" | "ja_passou";

/** Dois meses de dias seguidos: mais que isso, a recepção suspende em partes. */
export const MAX_DIAS_DE_UMA_VEZ = 62;

export const MENSAGEM_DO_INTERVALO: Record<ErroDeIntervalo, string> = {
  sem_dias: "Toque no calendário os dias em que não haverá atendimento.",
  dias_demais: `Escolha no máximo ${MAX_DIAS_DE_UMA_VEZ} dias de uma vez.`,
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

export type EntradaDosDias = { dias: readonly string[]; das: string; as: string };

/** Vários dias com o mesmo "Das" e "Às", em ordem e sem repetir. Um dia inválido recusa todos. */
export function validarDias(entrada: EntradaDosDias, agora: Date): Result<Intervalo[], ErroDeIntervalo> {
  const dias = [...new Set(entrada.dias)].sort();
  if (dias.length === 0) return err("sem_dias");
  if (dias.length > MAX_DIAS_DE_UMA_VEZ) return err("dias_demais");

  const resultados = dias.map((dia) => validarIntervalo({ dia, das: entrada.das, as: entrada.as }, agora));
  const recusado = resultados.find((resultado) => !resultado.ok);
  if (recusado && !recusado.ok) return err(recusado.error);
  return ok(resultados.flatMap((resultado) => (resultado.ok ? [resultado.value] : [])));
}

/**
 * Quantas consultas a suspensão cancelaria, para o calendário: as que encostam no intervalo e
 * ainda não começaram, a mesma regra da confirmação.
 */
export function quantasSeriamCanceladas(consultas: readonly Intervalo[], intervalo: Intervalo, agora: Date): number {
  return consultas.filter((consulta) => consulta.startsAt > agora && sobrepoe(consulta, intervalo)).length;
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

const dasAs = (intervalo: Intervalo): string => `das ${formatHora(intervalo.startsAt)} às ${formatHora(intervalo.endsAt)}`;

/** "na quarta-feira, 3 de dezembro" (dia todo) ou "na quarta-feira, 3 de dezembro, das 8h às 12h". */
function quandoNumDia(intervalo: Intervalo): string {
  const dia = comArtigo(diaPorExtenso(intervalo.startsAt));
  return ehDiaTodo(intervalo) ? dia : `${dia}, ${dasAs(intervalo)}`;
}

/** "em 3 de dezembro e 4 de dezembro", com ", das 8h às 12h" quando o horário é o mesmo em todos. */
function quandoEmVariosDias(intervalos: readonly Intervalo[]): string {
  const [primeiro] = intervalos;
  const mesmoHorario = intervalos.every((intervalo) => dasAs(intervalo) === dasAs(primeiro));
  if (mesmoHorario) {
    const dias = `em ${listar(intervalos.map((intervalo) => formatDiaEMes(intervalo.startsAt)))}`;
    return ehDiaTodo(primeiro) ? dias : `${dias}, ${dasAs(primeiro)}`;
  }
  const cadaDia = (intervalo: Intervalo): string =>
    ehDiaTodo(intervalo) ? formatDiaEMes(intervalo.startsAt) : `${formatDiaEMes(intervalo.startsAt)} ${dasAs(intervalo)}`;
  return `em ${listar(intervalos.map(cadaDia))}`;
}

/** Quando a clínica não terá atendimento, para o aviso ao paciente. Os intervalos vêm em ordem. */
export function quandoDaSuspensao(intervalos: readonly Intervalo[]): string {
  return intervalos.length === 1 ? quandoNumDia(intervalos[0]) : quandoEmVariosDias(intervalos);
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
