import type { Metadata } from "next";
import Link from "next/link";
import { AgendaDaEquipe } from "@/components/AgendaDaEquipe";
import { classesBotaoPequeno } from "@/components/Botao";
import { CLASSES_CAMPO } from "@/components/Campo";
import { lerDia, lerTexto, lerVisao } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";
import { profissionaisAtivos } from "@/features/equipe/cadastro";

export const metadata: Metadata = { title: "Agenda" };

export default async function PaginaAgendaAdmin({ searchParams }: PageProps<"/admin/agenda">) {
  await requireStaff(["ADMIN"]);
  const parametros = await searchParams;
  const dia = lerDia(parametros.dia);
  const visao = lerVisao(parametros.visao);
  const professionalId = lerTexto(parametros.profissional);
  const profissionais = await profissionaisAtivos();

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Agenda</h1>
        <Link href={`/admin/agenda/nova?dia=${dia}`} className={classesBotaoPequeno("primario")}>
          Nova consulta
        </Link>
      </div>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="dia" value={dia} />
        <input type="hidden" name="visao" value={visao} />
        <div className="flex flex-col gap-1">
          <label htmlFor="profissional" className="font-bold">
            Profissional
          </label>
          <select
            id="profissional"
            name="profissional"
            defaultValue={professionalId ?? ""}
            className={`${CLASSES_CAMPO} min-h-11 py-1 text-sm`}
          >
            <option value="">Todos</option>
            {profissionais.map((profissional) => (
              <option key={profissional.id} value={profissional.id}>
                {profissional.name}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={classesBotaoPequeno("secundario")}>
          Filtrar
        </button>
      </form>

      <p>Linhas em destaque: o paciente avisou que não vai poder ir. Ligue para remarcar ou cancele.</p>

      <AgendaDaEquipe
        caminho="/admin/agenda"
        perfil="ADMIN"
        dia={dia}
        visao={visao}
        professionalId={professionalId}
      />
    </>
  );
}
