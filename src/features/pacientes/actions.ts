"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/features/auth/http";
import { primeiroErro, texto, type EstadoFormulario } from "@/lib/formulario";
import { parsePhoneBR } from "@/lib/telefone";
import { atualizarPaciente, criarPaciente } from "./cadastro";
import { anonimizarPaciente, encerrarSessoes, excluirPaciente } from "./lgpd";

const nome = z
  .string()
  .min(2, "Digite o nome do paciente.")
  .max(80, "O nome está muito longo (máximo de 80 letras).");

const ERRO_TELEFONE = "Confira o celular: DDD e número, por exemplo (62) 99999-1234.";

type DadosValidos = { name: string; phone: string };

function lerPaciente(formData: FormData): { ok: true; dados: DadosValidos } | { ok: false; erro: string } {
  const name = nome.safeParse(texto(formData, "nome"));
  if (!name.success) return { ok: false, erro: primeiroErro(name.error) };

  const phone = parsePhoneBR(texto(formData, "telefone"));
  if (!phone.ok) return { ok: false, erro: ERRO_TELEFONE };
  return { ok: true, dados: { name: name.data, phone: phone.value } };
}

export async function criarPacienteAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const lido = lerPaciente(formData);
  if (!lido.ok) return { erro: lido.erro };

  const resultado = await criarPaciente(session, lido.dados);
  if (!resultado.ok) return { erro: "Você não tem permissão para cadastrar pacientes." };

  revalidatePath("/admin/pacientes");
  return { aviso: `${lido.dados.name} foi cadastrado(a).` };
}

export async function atualizarPacienteAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const id = z.string().min(1).max(40).safeParse(texto(formData, "id"));
  const lido = lerPaciente(formData);
  if (!id.success) redirect("/admin/pacientes");
  if (!lido.ok) return { erro: lido.erro };

  const resultado = await atualizarPaciente(session, id.data, lido.dados);
  if (!resultado.ok) return { erro: "Paciente não encontrado. Atualize a página." };

  revalidatePath("/admin/pacientes");
  return { aviso: "Dados salvos." };
}

const NAO_ENCONTRADO = "Paciente não encontrado. Volte para a lista de pacientes.";

const plural = (quantidade: number, um: string, varios: string): string =>
  `${quantidade} ${quantidade === 1 ? um : varios}`;

function lerId(formData: FormData): string {
  const id = z.string().min(1).max(40).safeParse(texto(formData, "id"));
  if (!id.success) redirect("/admin/pacientes");
  return id.data;
}

export async function encerrarSessoesAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const resultado = await encerrarSessoes(session, lerId(formData));
  if (!resultado.ok) return { erro: NAO_ENCONTRADO };

  const { sessoes, aparelhos } = resultado.value;
  const encerradas = plural(sessoes, "sessão encerrada", "sessões encerradas");
  const removidos = plural(aparelhos, "aparelho removido", "aparelhos removidos");
  return { aviso: `${encerradas} e ${removidos} dos lembretes. O paciente precisa entrar de novo com o código.` };
}

export async function anonimizarPacienteAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const id = lerId(formData);
  const resultado = await anonimizarPaciente(session, id);
  if (!resultado.ok) return { erro: NAO_ENCONTRADO };

  revalidatePath("/admin/pacientes");
  redirect(`/admin/pacientes/${id}`);
}

export async function excluirPacienteAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const resultado = await excluirPaciente(session, lerId(formData));
  if (!resultado.ok) return { erro: NAO_ENCONTRADO };

  revalidatePath("/admin/pacientes");
  redirect("/admin/pacientes");
}
