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

function descreverSuspensao(datas: Date[]): string {
  if (datas.length <= 1) return "Neste horário a clínica não terá atendimento.";
  const lista = datas.slice(0, MAX_CONFLITOS_NA_TELA).map((d) => `${formatDataCurta(d)} às ${formatHora(d)}`);
  const resto = datas.length - lista.length;
  const sufixo = resto > 0 ? ` (e mais ${resto})` : "";
  return `A série não foi criada: nestas datas a clínica não terá atendimento: ${lista.join("; ")}${sufixo}. Crie a série depois desse dia ou reabra o atendimento.`;
}

const MENSAGEM_DE_ERRO: Record<Exclude<ErroAgenda["tipo"], "conflito" | "suspenso">, string> = {
  proibido: "Você não tem permissão para fazer isso.",
  dados_invalidos: "O paciente não está mais disponível. Atualize a página.",
  nao_encontrada: "Consulta não encontrada. Atualize a página.",
  transicao_invalida: "Esta consulta não pode mais ser alterada desse jeito.",
};

function mensagemDoErro(erro: ErroAgenda): string {
  if (erro.tipo === "conflito") return descreverConflitos(erro.conflitos);
  if (erro.tipo === "suspenso") return descreverSuspensao(erro.datas);
  return MENSAGEM_DE_ERRO[erro.tipo];
}

const esquemaAgendar = z.object({
  patientId: id,
  dia,
  hora,
  diasDaSemana: z.array(z.coerce.number().int().min(0).max(6)).max(7),
  semanas: z.coerce.number().int().min(1, "Informe por quantas semanas repetir.").max(26, "No máximo 26 semanas."),
});

/** Cria uma consulta, ou uma série quando algum dia da semana foi marcado. */
export async function agendarAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const dados = esquemaAgendar.safeParse({
    patientId: texto(formData, "patientId"),
    dia: texto(formData, "dia"),
    hora: texto(formData, "hora"),
    diasDaSemana: textos(formData, "diasDaSemana"),
    semanas: texto(formData, "semanas") || "1",
  });
  if (!dados.success) return { erro: primeiroErro(dados.error) };

  const { diasDaSemana, semanas, ...consulta } = dados.data;
  const resultado =
    diasDaSemana.length > 0
      ? await criarSerie(session, { ...consulta, primeiroDia: consulta.dia, diasDaSemana, semanas })
      : await criarConsulta(session, { ...consulta, startsAt: deLocalParaUtc(consulta.dia, consulta.hora) });
  if (!resultado.ok) return { erro: mensagemDoErro(resultado.error) };

  // O aviso ao paciente sai logo depois da resposta; se falhar, o job periódico envia.
  after(enviarAvisosAgora);
  redirect(`/admin/agenda?dia=${consulta.dia}`);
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
