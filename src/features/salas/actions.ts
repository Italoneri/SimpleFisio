"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/features/auth/http";
import { primeiroErro, texto, type EstadoFormulario } from "@/lib/formulario";
import { criarSala, definirSalaAtiva, type ErroDeSala } from "./cadastro";

const MENSAGEM: Record<ErroDeSala, string> = {
  proibido: "Você não tem permissão para fazer isso.",
  nome_em_uso: "Já existe uma sala com este nome.",
  nao_encontrada: "Sala não encontrada. Atualize a página.",
};

const nome = z.string().min(1, "Digite o nome da sala.").max(60, "O nome está muito longo.");

export async function criarSalaAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const dados = nome.safeParse(texto(formData, "nome"));
  if (!dados.success) return { erro: primeiroErro(dados.error) };

  const resultado = await criarSala(session, dados.data);
  if (!resultado.ok) return { erro: MENSAGEM[resultado.error] };

  revalidatePath("/admin/salas");
  return { aviso: `${dados.data} criada.` };
}

const esquemaAtivar = z.object({ id: z.string().min(1).max(40), ativa: z.enum(["sim", "nao"]) });

export async function definirSalaAtivaAction(formData: FormData): Promise<void> {
  const session = await requireStaff(["ADMIN"]);
  const dados = esquemaAtivar.safeParse({ id: texto(formData, "id"), ativa: texto(formData, "ativa") });
  if (!dados.success) return;

  await definirSalaAtiva(session, dados.data.id, dados.data.ativa === "sim");
  revalidatePath("/admin/salas");
}
