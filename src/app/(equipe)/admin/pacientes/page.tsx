import type { Metadata } from "next";
import Link from "next/link";
import { classesBotaoPequeno } from "@/components/Botao";
import { Campo, CLASSES_CAMPO } from "@/components/Campo";
import { CampoTelefone } from "@/components/CampoTelefone";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { lerTexto } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";
import { criarPacienteAction } from "@/features/pacientes/actions";
import { listarPacientes } from "@/features/pacientes/cadastro";
import { formatPhoneDisplay } from "@/lib/telefone";

export const metadata: Metadata = { title: "Pacientes" };

const CELULA = "border-b border-borda px-3 py-2 text-left";

export default async function PaginaPacientes({ searchParams }: PageProps<"/admin/pacientes">) {
  await requireStaff(["ADMIN"]);
  const parametros = await searchParams;
  const busca = lerTexto(parametros.busca);
  const pagina = Math.max(Number(lerTexto(parametros.pagina) ?? "1") || 1, 1);
  const { itens, total, paginas } = await listarPacientes({ pagina, busca });

  const linkDaPagina = (numero: number): string => {
    const consulta = new URLSearchParams({ pagina: String(numero) });
    if (busca) consulta.set("busca", busca);
    return `/admin/pacientes?${consulta.toString()}`;
  };

  return (
    <>
      <h1 className="text-2xl font-bold">Pacientes</h1>

      <section aria-labelledby="novo" className="flex max-w-xl flex-col gap-3 rounded-xl border-2 border-borda p-4">
        <h2 id="novo" className="text-lg font-bold">
          Cadastrar paciente
        </h2>
        <p>
          Guardamos apenas o nome e o celular. O paciente entra no aplicativo com este número. Ao cadastrar, aparece
          um código de entrada para você passar a ele.
        </p>
        <FormularioDeAcao acao={criarPacienteAction} rotuloDoBotao="Cadastrar" rotuloEnviando="Cadastrando…">
          <Campo name="nome" rotulo="Nome completo" autoComplete="off" required />
          <CampoTelefone rotulo="Celular com DDD" />
        </FormularioDeAcao>
      </section>

      <section aria-labelledby="lista" className="flex flex-col gap-3">
        <h2 id="lista" className="text-lg font-bold">
          Pacientes cadastrados ({total})
        </h2>
        <form method="get" className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="busca" className="font-bold">
              Procurar pelo nome
            </label>
            <input
              id="busca"
              name="busca"
              defaultValue={busca ?? ""}
              className={`${CLASSES_CAMPO} min-h-11 py-1 text-sm`}
            />
          </div>
          <button type="submit" className={classesBotaoPequeno("secundario")}>
            Procurar
          </button>
        </form>

        {itens.length === 0 ? (
          <p>Nenhum paciente encontrado.</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="tabela-empilhada w-full border-collapse sm:min-w-[32rem]">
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
                      {paciente.phone ? formatPhoneDisplay(paciente.phone) : "—"}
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
