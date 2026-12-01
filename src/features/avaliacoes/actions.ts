"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requirePatient, requireStaff } from "@/features/auth/http";
import { FeedbackTopic } from "@/generated/prisma/client";
import { texto, textos, type EstadoFormulario } from "@/lib/formulario";
import type { PatientSession } from "@/features/auth/sessao";
import { contarMais, darNota, excluirAvaliacao, refazerNota } from "./avaliacoes";
import { registrarLigacaoDaAvaliacao } from "./recepcao";
import { LIMITE_DO_COMENTARIO, type Nota } from "./regras";

const id = z.string().min(1).max(40);
const nota = z.coerce.number().pipe(z.literal([1, 2, 3, 4, 5]));
const esquemaNota = z.object({ id, nota: z.union([z.literal("dispensar"), nota]) });
const esquemaDetalhes = z.object({ id, temas: z.array(z.enum(FeedbackTopic)).max(Object.keys(FeedbackTopic).length), comentario: z.string() });

const ERRO_DO_COMENTARIO_LONGO = `O texto pode ter até ${LIMITE_DO_COMENTARIO} letras. Apague um pouco e envie de novo.`;

/** "Enviar de novo" pelo Histórico: troca a resposta e sempre termina em redirect. */
async function refazer(session: PatientSession, appointmentId: string, escolhida: Nota | "dispensar"): Promise<never> {
  const nota = escolhida === "dispensar" ? null : escolhida;
  const resultado = await refazerNota(session, appointmentId, nota);
  if (!resultado.ok) redirect("/historico");
  redirect(nota === null ? "/historico?avaliacao=refeita" : `/inicio/avaliar/${appointmentId}/mais`);
}

/** Nota de 1 a 5, ou "Não quero avaliar". Funciona sem JavaScript: é um envio de formulário comum. */
export async function darNotaAction(formData: FormData): Promise<void> {
  const session = await requirePatient();
  const dados = esquemaNota.safeParse({ id: texto(formData, "id"), nota: texto(formData, "nota") });
  if (!dados.success) redirect("/inicio");

  const { id: appointmentId, nota: escolhida } = dados.data;
  if (formData.get("refazer") === "sim") await refazer(session, appointmentId, escolhida);
  if (escolhida === "dispensar") {
    const dispensada = await darNota(session, appointmentId, null);
    redirect(dispensada.ok ? "/inicio?avaliacao=dispensada" : "/inicio");
  }

  const resultado = await darNota(session, appointmentId, escolhida);
  redirect(resultado.ok ? `/inicio/avaliar/${appointmentId}/mais` : "/inicio");
}

/** Temas, comentário e pedido de contato. Tudo é opcional: enviar vazio leva a "Obrigado". */
export async function contarMaisAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const session = await requirePatient();
  const dados = esquemaDetalhes.safeParse({
    id: texto(formData, "id"),
    temas: textos(formData, "temas"),
    comentario: texto(formData, "comentario"),
  });
  if (!dados.success) redirect("/inicio");

  const { id: appointmentId, temas, comentario } = dados.data;
  const resultado = await contarMais(session, appointmentId, {
    temas,
    comentario,
    querContato: formData.get("querContato") === "sim",
  });
  if (!resultado.ok) {
    if (resultado.error === "comentario_longo") return { erro: ERRO_DO_COMENTARIO_LONGO };
    // Segundo envio (duas abas, voltar do navegador): a página "Obrigado" já sabe o que mostrar ou volta ao Início.
    redirect(`/inicio/avaliar/${appointmentId}/obrigado`);
  }
  redirect(`/inicio/avaliar/${appointmentId}/obrigado`);
}

/** "Sim, excluir" no Histórico. Segundo envio também volta com o aviso: a avaliação já não existe. */
export async function excluirAvaliacaoAction(formData: FormData): Promise<void> {
  const session = await requirePatient();
  const appointmentId = id.safeParse(texto(formData, "id"));
  if (!appointmentId.success) redirect("/historico");
  const resultado = await excluirAvaliacao(session, appointmentId.data);
  redirect(resultado.ok ? "/historico?avaliacao=excluida" : "/historico");
}

const ATUALIZE ="Não foi possível fazer isso. Atualize a página.";

/** "Já liguei": o pedido sai de "Pediram contato". */
export async function jaLigueiAvaliacaoAction(_anterior: EstadoFormulario, formData: FormData): Promise<EstadoFormulario> {
  const session = await requireStaff(["ADMIN"]);
  const feedbackId = id.safeParse(texto(formData, "feedbackId"));
  if (!feedbackId.success) return { erro: ATUALIZE };

  const resultado = await registrarLigacaoDaAvaliacao(session, feedbackId.data);
  if (!resultado.ok) return { erro: ATUALIZE };
  revalidatePath("/admin/avaliacoes");
  return {};
}
