"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import type { EstadoFormulario } from "@/lib/formulario";
import { parsePhoneBR, type PhoneError } from "@/lib/telefone";
import {
  clearLoginCookies,
  clearSessionCookie,
  clientIp,
  getOtpPhoneCookie,
  getPendingPhone,
  getSession,
  ROTA_ENTRAR_EQUIPE,
  ROTA_ENTRAR_PACIENTE,
  setOtpPhoneCookie,
  setPendingPhoneCookie,
  setSessionCookie,
} from "./http";
import { loginStaff, type LoginStaffError } from "./loginEquipe";
import { pacientesDoTelefone, requestOtp, verifyOtp } from "./otp";
import { createPatientSession, createStaffSession, destroySession, switchPatient } from "./sessao";

const ERRO_TELEFONE: Record<PhoneError, string> = {
  incompleto: "O número parece incompleto. Confira se colocou o DDD.",
  invalido: "Este não parece um número de celular. Digite o DDD e o número, por exemplo (62) 99999-1234.",
};

const MUITAS_TENTATIVAS =
  "Você pediu muitos códigos em pouco tempo. Espere 15 minutos e tente de novo, ou ligue para a clínica.";

// Uma resposta só para código errado, vencido ou bloqueado: quem digita o celular sem pedir SMS
// não pode descobrir, pela mensagem, se aquele número tem um código da clínica ativo.
const ERRO_CODIGO =
  "O código não confere ou não vale mais. Confira os 6 números e tente de novo. Se não der certo, peça um novo código.";

const ERRO_LOGIN_EQUIPE: Record<LoginStaffError, string> = {
  invalid: "E-mail ou senha incorretos.",
  rate_limited: "Muitas tentativas. Espere 15 minutos e tente de novo.",
};

const texto = (formData: FormData, campo: string): string => {
  const valor = formData.get(campo);
  return typeof valor === "string" ? valor : "";
};

export async function pedirCodigo(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const telefone = parsePhoneBR(texto(formData, "telefone"));
  if (!telefone.ok) return { erro: ERRO_TELEFONE[telefone.error] };

  const resultado = await requestOtp({ phone: telefone.value, ip: await clientIp() });
  if (resultado.status === "rate_limited") return { erro: MUITAS_TENTATIVAS };

  await setOtpPhoneCookie(telefone.value);
  redirect("/entrar/codigo");
}

/** Quem já recebeu um código da clínica vai direto para a tela do código: nenhum SMS é pedido. */
export async function informarCodigoDaClinica(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const telefone = parsePhoneBR(texto(formData, "telefone"));
  if (!telefone.ok) return { erro: ERRO_TELEFONE[telefone.error] };

  await setOtpPhoneCookie(telefone.value);
  redirect("/entrar/codigo?origem=clinica");
}

export async function reenviarCodigo(): Promise<EstadoFormulario> {
  const phone = await getOtpPhoneCookie();
  if (!phone) redirect(ROTA_ENTRAR_PACIENTE);

  const resultado = await requestOtp({ phone, ip: await clientIp() });
  if (resultado.status === "rate_limited") return { erro: MUITAS_TENTATIVAS };
  return { aviso: "Enviamos um novo código. Ele vale por 10 minutos." };
}

export async function conferirCodigo(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const phone = await getOtpPhoneCookie();
  if (!phone) redirect(ROTA_ENTRAR_PACIENTE);

  const code = texto(formData, "codigo").replace(/\D/g, "");
  if (code.length !== 6) return { erro: "O código tem 6 números. Confira e digite de novo." };

  const resultado = await verifyOtp({ phone, code });
  if (resultado.status !== "ok") return { erro: ERRO_CODIGO };

  if (resultado.patients.length > 1) {
    await setPendingPhoneCookie(phone);
    redirect("/entrar/quem");
  }
  await setSessionCookie(await createPatientSession(resultado.patients[0].id, phone));
  await clearLoginCookies();
  redirect("/inicio");
}

const esquemaEscolha = z.object({ patientId: z.string().min(1).max(64) });

/** "Quem é você?": vale logo depois do OTP (telefone pendente) e também para trocar de pessoa. */
export async function escolherPaciente(formData: FormData): Promise<void> {
  const escolha = esquemaEscolha.safeParse({ patientId: texto(formData, "patientId") });
  if (!escolha.success) redirect("/entrar/quem");

  const session = await getSession();
  if (session?.kind === "PATIENT") {
    await switchPatient(session, escolha.data.patientId);
    redirect("/inicio");
  }

  const phone = await getPendingPhone();
  if (!phone) redirect(ROTA_ENTRAR_PACIENTE);

  const pacientes = await pacientesDoTelefone(phone);
  const escolhido = pacientes.find((p) => p.id === escolha.data.patientId);
  if (!escolhido) redirect("/entrar/quem");

  await setSessionCookie(await createPatientSession(escolhido.id, phone));
  await clearLoginCookies();
  redirect("/inicio");
}

export async function sair(): Promise<void> {
  const session = await getSession();
  if (session) await destroySession(session.sessionId);
  await clearSessionCookie();
  redirect(session?.kind === "STAFF" ? ROTA_ENTRAR_EQUIPE : ROTA_ENTRAR_PACIENTE);
}

const esquemaLoginEquipe = z.object({
  email: z.email().max(200),
  password: z.string().min(1).max(200),
});

export async function entrarEquipe(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const dados = esquemaLoginEquipe.safeParse({
    email: texto(formData, "email").trim(),
    password: texto(formData, "senha"),
  });
  if (!dados.success) return { erro: "Preencha o e-mail e a senha." };

  const resultado = await loginStaff({ ...dados.data, ip: await clientIp() });
  if (!resultado.ok) return { erro: ERRO_LOGIN_EQUIPE[resultado.error] };

  await setSessionCookie(await createStaffSession(resultado.value.userId));
  redirect("/");
}
