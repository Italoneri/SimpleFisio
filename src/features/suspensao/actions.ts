"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { requirePatient, requireStaff } from "@/features/auth/http";
import { enviarAvisosAgora } from "@/features/lembretes/consulta";
import { texto, textos, type EstadoFormulario } from "@/lib/formulario";
import { logger } from "@/lib/logger";
import { marcarCiente, registrarLigacao } from "./avisos";
import { MENSAGEM_DO_INTERVALO, validarDias } from "./regras";
import { reabrirAtendimento, suspenderAtendimento } from "./suspender";

const id = z.string().min(1).max(40);

const ATUALIZE = "Não foi possível fazer isso. Atualize a página.";

/** "Confirmar e avisar os pacientes". */
export async function suspenderAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const entrada = { dias: textos(formData, "dia"), das: texto(formData, "das"), as: texto(formData, "as") };
  const intervalos = validarDias(entrada, new Date());
  if (!intervalos.ok) return { erro: MENSAGEM_DO_INTERVALO[intervalos.error] };

  const resultado = await suspenderAtendimento(session, intervalos.value);
  if (!resultado.ok) return { erro: ATUALIZE };

  // Os avisos saem logo depois da resposta; se falhar, o job periódico envia.
  after(enviarAvisosAgora);
  redirect(`/admin/agenda/suspensoes/${resultado.value.suspensionId}`);
}

export async function reabrirAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const suspensionId = id.safeParse(texto(formData, "id"));
  if (!suspensionId.success) return { erro: ATUALIZE };

  const resultado = await reabrirAtendimento(session, suspensionId.data);
  if (!resultado.ok) return { erro: ATUALIZE };
  redirect(`/admin/agenda/suspensoes/${suspensionId.data}`);
}

const esquemaJaLiguei = z.object({ reminderId: id, suspensionId: id });

/** "Já liguei": o paciente sai de "Precisa ligar". */
export async function jaLigueiAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const dados = esquemaJaLiguei.safeParse({
    reminderId: texto(formData, "reminderId"),
    suspensionId: texto(formData, "suspensionId"),
  });
  if (!dados.success) return { erro: ATUALIZE };

  const resultado = await registrarLigacao(session, dados.data.reminderId);
  if (!resultado.ok) return { erro: ATUALIZE };
  revalidatePath(`/admin/agenda/suspensoes/${dados.data.suspensionId}`);
  return {};
}

/** Chamada pelo Início quando o recado da suspensão aparece na tela, sem o paciente tocar em nada. */
export async function marcarCienteAction(): Promise<void> {
  const session = await requirePatient();
  const marcados = await marcarCiente(session.patientId);
  if (marcados > 0) logger.info("suspensao.ciente", { patientId: session.patientId, marcados });
}
