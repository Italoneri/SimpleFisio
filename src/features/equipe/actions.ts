"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/features/auth/http";
import { primeiroErro, texto, type EstadoFormulario } from "@/lib/formulario";
import { atualizarUsuario, criarUsuario, redefinirSenha, type ErroDeEquipe } from "./cadastro";

const id = z.string().min(1).max(40);
const nome = z.string().min(2, "Digite o nome completo.").max(80);
const email = z.email("Digite um e-mail válido.").max(200);
const senha = z.string().min(10, "A senha precisa ter pelo menos 10 caracteres.").max(200);

const MENSAGEM: Record<ErroDeEquipe, string> = {
  proibido: "Você não tem permissão para fazer isso.",
  email_em_uso: "Já existe uma conta com este e-mail.",
  nao_encontrado: "Conta não encontrada. Atualize a página.",
  propria_conta: "Você não pode desativar a sua própria conta.",
};

const esquemaCriar = z.object({ name: nome, email, password: senha });

export async function criarUsuarioAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const dados = esquemaCriar.safeParse({
    name: texto(formData, "nome"),
    email: texto(formData, "email"),
    password: formData.get("senha"),
  });
  if (!dados.success) return { erro: primeiroErro(dados.error) };

  const resultado = await criarUsuario(session, dados.data);
  if (!resultado.ok) return { erro: MENSAGEM[resultado.error] };

  revalidatePath("/admin/equipe");
  return { aviso: `Conta de ${dados.data.name} criada.` };
}

const esquemaAtualizar = z.object({ id, name: nome, email, active: z.boolean() });

export async function atualizarUsuarioAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const dados = esquemaAtualizar.safeParse({
    id: texto(formData, "id"),
    name: texto(formData, "nome"),
    email: texto(formData, "email"),
    active: formData.get("ativo") === "on",
  });
  if (!dados.success) return { erro: primeiroErro(dados.error) };

  const { id: userId, ...edicao } = dados.data;
  const resultado = await atualizarUsuario(session, userId, edicao);
  if (!resultado.ok) return { erro: MENSAGEM[resultado.error] };

  revalidatePath("/admin/equipe");
  return { aviso: "Dados salvos." };
}

const esquemaSenha = z.object({ id, password: senha });

export async function redefinirSenhaAction(
  _anterior: EstadoFormulario,
  formData: FormData,
): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const dados = esquemaSenha.safeParse({ id: texto(formData, "id"), password: formData.get("senha") });
  if (!dados.success) return { erro: primeiroErro(dados.error) };

  const resultado = await redefinirSenha(session, dados.data.id, dados.data.password);
  if (!resultado.ok) return { erro: MENSAGEM[resultado.error] };

  return { aviso: "Senha trocada. As sessões abertas desta conta foram encerradas." };
}
