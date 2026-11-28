"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStaff } from "@/features/auth/http";
import type { CodigoEmitido } from "@/features/auth/otp";
import { formatDiaEHora } from "@/lib/datas";
import { primeiroErro, texto, type EstadoFormulario } from "@/lib/formulario";
import { parsePhoneBR } from "@/lib/telefone";
import { atualizarPaciente, criarPaciente, gerarCodigoDeAcesso, type ErroDeCodigo } from "./cadastro";
import { anonimizarPaciente, encerrarSessoes, excluirPaciente } from "./lgpd";

const nome = z
  .string()
  .min(2, "Digite o nome do paciente.")
  .max(80, "O nome está muito longo (máximo de 80 letras).");

const ERRO_TELEFONE = "Confira o celular: DDD e número, por exemplo (62) 99999-1234.";

// No iPhone, o aplicativo instalado não divide o login com o Safari, e o código é de uso único:
// quem entra pelo Safari e só depois instala precisaria de um código novo.
const ROTEIRO_DA_RECEPCAO =
  "1) Peça para o paciente instalar o aplicativo na tela inicial. 2) Peça para abrir o aplicativo pelo ícone. 3) Só então digitar o celular e o código.";

/** O admin só vê o código aqui, uma vez. Depois disso, só gerando outro. */
function avisoDoCodigo({ code, expiresAt }: CodigoEmitido): string {
  const legivel = `${code.slice(0, 3)} ${code.slice(3)}`;
  return `Código de entrada: ${legivel}. Vale até ${formatDiaEHora(expiresAt)}. Anote agora: ele não aparece de novo. ${ROTEIRO_DA_RECEPCAO}`;
}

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
  return { aviso: `${lido.dados.name} foi cadastrado(a). ${avisoDoCodigo(resultado.value.codigo)}` };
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

const ERRO_DE_CODIGO: Record<ErroDeCodigo, string> = {
  proibido: "Você não tem permissão para gerar código.",
  nao_encontrado: NAO_ENCONTRADO,
  inativo: "Este paciente está inativo e não pode receber código.",
};

export async function gerarCodigoAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const id = lerId(formData);
  const resultado = await gerarCodigoDeAcesso(session, id);
  if (!resultado.ok) return { erro: ERRO_DE_CODIGO[resultado.error] };

  revalidatePath(`/admin/pacientes/${id}`);
  return { aviso: avisoDoCodigo(resultado.value) };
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
