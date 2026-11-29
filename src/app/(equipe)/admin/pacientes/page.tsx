import type { Metadata } from "next";
import Link from "next/link";
import { classesBotaoPequeno } from "@/components/Botao";
import { lerTexto } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";
import { listarPacientes } from "@/features/pacientes/cadastro";
import { AJUDA_DOS_LEMBRETES, SituacaoDosLembretes } from "@/components/SituacaoDosLembretes";
import { formatPhoneDisplay } from "@/lib/telefone";
import { BuscaDePacientes } from "./BuscaDePacientes";

export const metadata: Metadata = { title: "Pacientes" };

const CELULA = "border-b border-borda px-3 py-2 text-left";

export default async function PaginaPacientes({ searchParams }: PageProps<"/admin/pacientes">) {
  await requireStaff(["ADMIN"]);
  const parametros = await searchParams;
  const busca = lerTexto(parametros.busca);
  const soSemLembretes = lerTexto(parametros.semLembretes) === "1";
  const pagina = Math.max(Number(lerTexto(parametros.pagina) ?? "1") || 1, 1);
  const { itens, total, paginas } = await listarPacientes({ pagina, busca, soSemLembretes });

  const linkDaPagina = (numero: number): string => {
    const consulta = new URLSearchParams({ pagina: String(numero) });
    if (busca) consulta.set("busca", busca);
    if (soSemLembretes) consulta.set("semLembretes", "1");
    return `/admin/pacientes?${consulta.toString()}`;
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Pacientes</h1>
        <Link href="/admin/pacientes/novo" className={classesBotaoPequeno()}>
          Novo paciente
        </Link>
      </div>

      <section aria-labelledby="lista" className="flex flex-col gap-3">
        <h2 id="lista" className="text-lg font-bold">
          Pacientes cadastrados ({total})
        </h2>
        <BuscaDePacientes busca={busca ?? ""} soSemLembretes={soSemLembretes} />
        <p className="text-texto-suave">{AJUDA_DOS_LEMBRETES}</p>

        {itens.length === 0 ? (
          <p>Nenhum paciente encontrado.</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="tabela-empilhada w-full border-collapse sm:min-w-[40rem]">
              <caption className="sr-only">Pacientes cadastrados</caption>
              <thead>
                <tr>
                  <th scope="col" className={`${CELULA} border-b-2`}>
                    Nome
                  </th>
                  <th scope="col" className={`${CELULA} border-b-2`}>
                    Celular
                  </th>
                  <th scope="col" className={`${CELULA} border-b-2`}>
                    Lembretes no celular
                  </th>
                  <th scope="col" className={`${CELULA} border-b-2`}>
                    Ações
                  </th>
                </tr>
              </thead>
              <tbody>
                {itens.map((paciente) => (
                  <tr key={paciente.id}>
                    <th scope="row" className={`${CELULA} font-bold`}>
                      {paciente.name}
                    </th>
                    <td data-rotulo="Celular" className={`${CELULA} whitespace-nowrap`}>
                      {paciente.phone ? formatPhoneDisplay(paciente.phone) : "Sem celular próprio"}
                      {paciente._count.guardians > 0 ? (
                        <span className="block text-texto-suave">
                          {paciente._count.guardians === 1 ? "1 responsável" : `${paciente._count.guardians} responsáveis`}
                        </span>
                      ) : null}
                    </td>
                    <td data-rotulo="Lembretes no celular" className={CELULA}>
                      <SituacaoDosLembretes ativadoEm={paciente.lembretesAtivadosEm} />
                    </td>
                    <td className={CELULA}>
                      <Link href={`/admin/pacientes/${paciente.id}`} className={classesBotaoPequeno("secundario")}>
                        Abrir<span className="sr-only">: {paciente.name}</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {paginas > 1 ? (
          <nav aria-label="Páginas" className="flex flex-wrap items-center gap-3">
            {pagina > 1 ? (
              <Link href={linkDaPagina(pagina - 1)} className={classesBotaoPequeno()}>
                ← Página anterior
              </Link>
            ) : null}
            <span>
              Página {pagina} de {paginas}
            </span>
            {pagina < paginas ? (
              <Link href={linkDaPagina(pagina + 1)} className={classesBotaoPequeno()}>
                Próxima página →
              </Link>
            ) : null}
          </nav>
        ) : null}
      </section>
    </>
  );
}
