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
import { AJUDA_DOS_LEMBRETES, SituacaoDosLembretes } from "@/components/SituacaoDosLembretes";
import { MAX_RESPONSAVEIS } from "@/features/pacientes/responsaveis";
import { formatPhoneDisplay } from "@/lib/telefone";

export const metadata: Metadata = { title: "Pacientes" };

const CELULA = "border-b border-borda px-3 py-2 text-left";
const LINHAS_DE_RESPONSAVEL = Array.from({ length: MAX_RESPONSAVEIS }, (_, i) => i + 1);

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
      <h1 className="text-2xl font-bold">Pacientes</h1>

      <section aria-labelledby="novo" className="flex max-w-xl flex-col gap-3 rounded-xl border-2 border-borda p-4">
        <h2 id="novo" className="text-lg font-bold">
          Cadastrar paciente
        </h2>
        <p>
          Guardamos apenas o nome e o celular. O paciente entra no aplicativo com este número. Ao cadastrar, aparece
          um código de entrada para cada celular cadastrado, para você passar a cada um.
        </p>
        <FormularioDeAcao acao={criarPacienteAction} rotuloDoBotao="Cadastrar" rotuloEnviando="Cadastrando…">
          <Campo name="nome" rotulo="Nome completo" autoComplete="off" required />
          <CampoTelefone rotulo="Celular com DDD (pode ficar vazio se houver responsável)" obrigatorio={false} />
          <fieldset className="flex flex-col gap-4 rounded-xl border-2 border-borda p-4">
            <legend className="px-2 text-lg font-bold">Responsáveis (opcional)</legend>
            <p>
              Familiar ou cuidador que vê as consultas e recebe os avisos do paciente. Cadastre o responsável só com
              a autorização do paciente ou do responsável legal.
            </p>
            {LINHAS_DE_RESPONSAVEL.map((linha) => (
              <div key={linha} className="flex flex-col gap-3 border-t-2 border-borda pt-3 first-of-type:border-t-0 first-of-type:pt-0">
                <Campo name={`responsavelNome${linha}`} rotulo={`Nome do responsável ${linha}`} autoComplete="off" />
                <CampoTelefone
                  name={`responsavelTelefone${linha}`}
                  rotulo={`Celular do responsável ${linha}`}
                  obrigatorio={false}
                />
              </div>
            ))}
          </fieldset>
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
          <label className="flex min-h-11 items-center gap-2 font-bold">
            <input type="checkbox" name="semLembretes" value="1" defaultChecked={soSemLembretes} className="size-6" />
            Só quem não ativou os lembretes
          </label>
          <button type="submit" className={classesBotaoPequeno("secundario")}>
            Procurar
          </button>
        </form>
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
