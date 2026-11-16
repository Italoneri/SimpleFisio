import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { cancelarAction } from "@/features/agenda/actions";
import { consultaComDetalhes } from "@/features/agenda/consultas";
import { requireStaff } from "@/features/auth/http";
import { formatDataPorExtenso } from "@/lib/datas";

export const metadata: Metadata = { title: "Cancelar consulta" };

/** Confirmação em página própria, sem pop-up: cancelar avisa o paciente e não tem como desfazer. */
export default async function PaginaCancelar({ params }: PageProps<"/admin/agenda/[id]/cancelar">) {
  const session = await requireStaff(["ADMIN"]);
  const { id } = await params;
  const consulta = await consultaComDetalhes(session, id);
  if (!consulta) notFound();

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-bold">Cancelar consulta?</h1>
      <p>
        <strong>{consulta.patient.name ?? "Paciente removido"}</strong>, {formatDataPorExtenso(consulta.startsAt)},
        com {consulta.professional.name}.
      </p>
      <p>O paciente recebe um aviso de cancelamento. Esta ação não pode ser desfeita.</p>

      <FormularioDeAcao
        acao={cancelarAction}
        rotuloDoBotao="Cancelar só esta consulta"
        rotuloEnviando="Cancelando…"
        variante="perigo"
      >
        <input type="hidden" name="id" value={consulta.id} />
        <input type="hidden" name="escopo" value="esta" />
      </FormularioDeAcao>

      {consulta.seriesId ? (
        <FormularioDeAcao
          acao={cancelarAction}
          rotuloDoBotao="Cancelar esta e as próximas da série"
          rotuloEnviando="Cancelando…"
          variante="perigo"
        >
          <input type="hidden" name="id" value={consulta.id} />
          <input type="hidden" name="escopo" value="esta_e_proximas" />
        </FormularioDeAcao>
      ) : null}

      <Link href={`/admin/agenda/${consulta.id}`} className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Não cancelar e voltar
      </Link>
    </div>
  );
}
