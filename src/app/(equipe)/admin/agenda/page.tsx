import type { Metadata } from "next";
import Link from "next/link";
import { AgendaDaEquipe } from "@/components/AgendaDaEquipe";
import { classesBotaoPequeno } from "@/components/Botao";
import { lerMes } from "@/features/agenda/calendario";
import { lerDia, lerVisao } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";

export const metadata: Metadata = { title: "Agenda" };

export default async function PaginaAgendaAdmin({ searchParams }: PageProps<"/admin/agenda">) {
  await requireStaff(["ADMIN"]);
  const parametros = await searchParams;
  const dia = lerDia(parametros.dia);
  const visao = lerVisao(parametros.visao);
  const mesDoCalendario = lerMes(parametros.calendario);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Agenda</h1>
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/agenda/suspender?dia=${dia}`} className={classesBotaoPequeno("secundario")}>
            Suspender atendimento
          </Link>
          <Link href={`/admin/agenda/nova?dia=${dia}`} className={classesBotaoPequeno("primario")}>
            Nova consulta
          </Link>
        </div>
      </div>

      <p>Linhas em destaque: o paciente avisou que não vai poder ir. Ligue para remarcar ou cancele.</p>

      <AgendaDaEquipe caminho="/admin/agenda" dia={dia} visao={visao} mesDoCalendario={mesDoCalendario} />
    </>
  );
}
