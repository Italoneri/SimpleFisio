import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requireStaff } from "@/features/auth/http";
import { reabrirAction } from "@/features/suspensao/actions";
import { descreverSuspensao } from "@/features/suspensao/regras";
import { buscarSuspensao } from "@/features/suspensao/suspender";

export const metadata: Metadata = { title: "Reabrir atendimento" };

/** Confirmação em página própria: reabrir libera novas marcações, mas não desfaz os cancelamentos. */
export default async function PaginaReabrir({ params }: PageProps<"/admin/agenda/suspensoes/[id]/reabrir">) {
  await requireStaff(["ADMIN"]);
  const { id } = await params;
  const suspensao = await buscarSuspensao(id);
  if (!suspensao) notFound();
  if (suspensao.reopenedAt) redirect(`/admin/agenda/suspensoes/${id}`);

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-bold">Reabrir o atendimento?</h1>
      <p className="text-lg">
        <strong>{descreverSuspensao(suspensao)}</strong>.
      </p>
      <p>
        A agenda volta a aceitar consultas neste horário. As consultas já canceladas continuam canceladas e nenhum
        paciente recebe aviso. Para remarcar alguém, crie a consulta de novo.
      </p>

      <FormularioDeAcao acao={reabrirAction} rotuloDoBotao="Reabrir o atendimento" rotuloEnviando="Reabrindo…">
        <input type="hidden" name="id" value={suspensao.id} />
      </FormularioDeAcao>

      <Link
        href={`/admin/agenda/suspensoes/${suspensao.id}`}
        className="inline-flex min-h-11 items-center font-bold text-primaria-forte underline"
      >
        Não reabrir e voltar
      </Link>
    </div>
  );
}
