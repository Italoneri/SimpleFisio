"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { requirePatient, requireStaff } from "@/features/auth/http";
import { enviarAvisosAgora } from "@/features/lembretes/consulta";
import { deLocalParaUtc, formatDataCurta, formatHora } from "@/lib/datas";
import { primeiroErro, texto, textos, type EstadoFormulario } from "@/lib/formulario";
import {
  cancelarConsulta,
  criarConsulta,
  criarSerie,
  diasDaSerie,
  marcarStatus,
  remarcarConsulta,
  responderPresenca,
  type Conflito,
  type ErroAgenda,
} from "./consultas";

const id = z.string().min(1).max(40);
const dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Escolha o dia da consulta.");
const hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Escolha o horário da consulta.");
const MAX_CONFLITOS_NA_TELA = 6;
const QUEM_ESTA_OCUPADO: Record<Conflito["tipo"], string> = {
  paciente: "o paciente já está marcado neste horário",
};

function descreverConflitos(conflitos: Conflito[]): string {
  const linhas = conflitos
    .slice(0, MAX_CONFLITOS_NA_TELA)
    .map((c) => `${formatDataCurta(c.startsAt)} às ${formatHora(c.startsAt)}: ${QUEM_ESTA_OCUPADO[c.tipo]}`);
  const resto = conflitos.length - linhas.length;
  const sufixo = resto > 0 ? ` (e mais ${resto})` : "";
  return `Conflito de horário, nada foi gravado. ${linhas.join("; ")}${sufixo}.`;
}

/** Uma série só é recusada assim quando todas as datas dela caem em atendimento suspenso. */
function descreverSuspensao(datas: Date[]): string {
  return datas.length <= 1
    ? "Neste horário a clínica não terá atendimento."
    : "A série não foi criada: em todas as datas a clínica não terá atendimento.";
}

const MENSAGEM_DE_ERRO: Record<Exclude<ErroAgenda["tipo"], "conflito" | "suspenso">, string> = {
  proibido: "Você não tem permissão para fazer isso.",
  sem_datas: "Marque pelo menos uma data no calendário.",
  dados_invalidos: "O paciente não está mais disponível. Atualize a página.",
  nao_encontrada: "Consulta não encontrada. Atualize a página.",
  transicao_invalida: "Esta consulta não pode mais ser alterada desse jeito.",
};

function mensagemDoErro(erro: ErroAgenda): string {
  if (erro.tipo === "conflito") return descreverConflitos(erro.conflitos);
  if (erro.tipo === "suspenso") return descreverSuspensao(erro.datas);
  return MENSAGEM_DE_ERRO[erro.tipo];
}

const MAX_DIAS_DO_CALENDARIO = 60;
const diasDoCalendario = z.array(dia).max(MAX_DIAS_DO_CALENDARIO, "Datas demais no calendário. Use a repetição semanal.");

/** Até 26 semanas com todos os dias marcados, mais os avulsos do calendário. */
const MAX_HORARIOS_PROPRIOS = 26 * 7 + MAX_DIAS_DO_CALENDARIO;
const FORMATO_DE_HORARIO_PROPRIO = /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/;

/** "2026-12-04T09:00" → ["2026-12-04", "09:00"]: o horário de uma data que foge do horário geral. */
const horarioProprio = z
  .string()
  .regex(FORMATO_DE_HORARIO_PROPRIO, "Horário de uma das datas inválido. Confira a lista de horários.")
  .transform((texto) => {
    const [diaDoHorario, horaDoHorario] = texto.split("T");
    return [diaDoHorario, horaDoHorario] as const;
  });

const esquemaAgendar = z.object({
  patientId: z.string().min(1, "Escolha o paciente na lista.").max(40),
  dia,
  hora,
  diasDaSemana: z.array(z.coerce.number().int().min(0).max(6)).max(7),
  semanas: z.coerce.number().int().min(1, "Informe por quantas semanas repetir.").max(26, "No máximo 26 semanas."),
  desmarcadas: diasDoCalendario,
  extras: diasDoCalendario,
  horaDoDia: z
    .array(horarioProprio)
    .max(MAX_HORARIOS_PROPRIOS)
    .transform((pares) => new Map(pares)),
});

type Agendamento = z.infer<typeof esquemaAgendar>;

/** Um dia só e nenhuma repetição: consulta avulsa, com o aviso de consulta marcada. */
function diaDaConsultaUnica(agendamento: Agendamento): string | undefined {
  if (agendamento.diasDaSemana.length > 0) return undefined;
  const dias = diasDaSerie({ ...agendamento, primeiroDia: agendamento.dia });
  return dias.length === 1 ? dias[0] : undefined;
}

/**
 * Cria uma consulta, ou uma série quando algum dia da semana foi marcado ou o calendário ganhou
 * dias avulsos. Sem JavaScript o calendário não envia nada e vale só a repetição.
 */
export async function agendarAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const dados = esquemaAgendar.safeParse({
    patientId: texto(formData, "patientId"),
    dia: texto(formData, "dia"),
    hora: texto(formData, "hora"),
    diasDaSemana: textos(formData, "diasDaSemana"),
    semanas: texto(formData, "semanas") || "1",
    desmarcadas: textos(formData, "desmarcadas"),
    extras: textos(formData, "extras"),
    horaDoDia: textos(formData, "horaDoDia"),
  });
  if (!dados.success) return { erro: primeiroErro(dados.error) };

  const agendamento = dados.data;
  const diaUnico = diaDaConsultaUnica(agendamento);
  const resultado = diaUnico
    ? await criarConsulta(session, {
        patientId: agendamento.patientId,
        startsAt: deLocalParaUtc(diaUnico, agendamento.horaDoDia.get(diaUnico) ?? agendamento.hora),
      })
    : await criarSerie(session, { ...agendamento, primeiroDia: agendamento.dia });
  if (!resultado.ok) return { erro: mensagemDoErro(resultado.error) };

  // O aviso ao paciente sai logo depois da resposta; se falhar, o job periódico envia.
  after(enviarAvisosAgora);
  redirect(`/admin/agenda?dia=${diaUnico ?? agendamento.dia}`);
}

const esquemaRemarcar = z.object({ id, dia, hora });

export async function remarcarAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const dados = esquemaRemarcar.safeParse({
    id: texto(formData, "id"),
    dia: texto(formData, "dia"),
    hora: texto(formData, "hora"),
  });
  if (!dados.success) return { erro: primeiroErro(dados.error) };

  const novoInicio = deLocalParaUtc(dados.data.dia, dados.data.hora);
  const resultado = await remarcarConsulta(session, dados.data.id, novoInicio);
  if (!resultado.ok) return { erro: mensagemDoErro(resultado.error) };

  after(enviarAvisosAgora);
  redirect(`/admin/agenda?dia=${dados.data.dia}`);
}

const esquemaCancelar = z.object({ id, escopo: z.enum(["esta", "esta_e_proximas"]) });

export async function cancelarAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const dados = esquemaCancelar.safeParse({ id: texto(formData, "id"), escopo: texto(formData, "escopo") });
  if (!dados.success) return { erro: "Não foi possível cancelar. Atualize a página." };

  const resultado = await cancelarConsulta(session, dados.data.id, dados.data.escopo);
  if (!resultado.ok) return { erro: mensagemDoErro(resultado.error) };

  after(enviarAvisosAgora);
  redirect("/admin/agenda");
}

const esquemaStatus = z.object({ id, status: z.enum(["CONFIRMADA", "REALIZADA", "FALTOU"]) });

export async function marcarStatusAction(formData: FormData): Promise<void> {
  const session = await requireStaff(["ADMIN"]);
  const dados = esquemaStatus.safeParse({ id: texto(formData, "id"), status: texto(formData, "status") });
  if (!dados.success) return;

  // Recusas (horário ainda não chegou) já são tratadas pela regra de negócio; a tela só mostra
  // os botões permitidos, então aqui basta atualizar a lista.
  await marcarStatus(session, dados.data.id, dados.data.status);
  revalidatePath("/admin/agenda");
}

const esquemaPresenca = z.object({ id, resposta: z.enum(["VAI", "NAO_VAI"]) });

const ERRO_DE_PRESENCA =
  "Não foi possível registrar sua resposta. Para falar sobre esta consulta, ligue para a clínica.";

/** "Vou comparecer" / "Não vou poder ir", na área do paciente. */
export async function responderPresencaAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requirePatient();
  const dados = esquemaPresenca.safeParse({ id: texto(formData, "id"), resposta: texto(formData, "resposta") });
  if (!dados.success) return { erro: ERRO_DE_PRESENCA };

  const resultado = await responderPresenca(session.patientId, dados.data.id, dados.data.resposta);
  if (!resultado.ok) return { erro: ERRO_DE_PRESENCA };

  redirect(dados.data.resposta === "VAI" ? "/inicio" : "/inicio/avisamos");
}
