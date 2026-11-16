import type { Metadata } from "next";
import Link from "next/link";
import { AreaRolavel } from "@/components/AreaRolavel";
import { classesBotaoPequeno } from "@/components/Botao";
import { lerTexto } from "@/features/agenda/periodo";
import { listarAuditoria, ROTULO_DA_ACAO, ROTULO_DA_ENTIDADE } from "@/features/auditoria/consulta";
import { requireStaff } from "@/features/auth/http";
import { formatDataCurta, formatHora } from "@/lib/datas";

export const metadata: Metadata = { title: "Auditoria" };

const CELULA = "border-b border-borda px-3 py-2 text-left align-top";

const quando = (data: Date): string => `${formatDataCurta(data)} às ${formatHora(data)}`;

/** `details` é um JSON livre; aqui vira "chave: valor" para leitura. */
function descrever(detalhes: unknown): string {
  if (typeof detalhes !== "object" || detalhes === null || Array.isArray(detalhes)) return "—";
  const pares = Object.entries(detalhes).map(([chave, valor]) => `${chave}: ${String(valor)}`);
  return pares.length > 0 ? pares.join(" · ") : "—";
}

export default async function PaginaAuditoria({ searchParams }: PageProps<"/admin/auditoria">) {
  await requireStaff(["ADMIN"]);
  const parametros = await searchParams;
  const pagina = Math.max(Number(lerTexto(parametros.pagina) ?? "1") || 1, 1);
  const { itens, total, paginas } = await listarAuditoria({ pagina });

  return (
    <>
      <h1 className="text-2xl font-bold">Auditoria</h1>
      <p>Quem fez o quê e quando no painel. O registro nunca guarda o celular completo de um paciente.</p>
      <p>{total} registro(s).</p>

      {itens.length === 0 ? (
        <p>Nenhum registro ainda.</p>
      ) : (
        <AreaRolavel rotulo="Registro de auditoria">
          <table className="tabela-empilhada w-full border-collapse sm:min-w-[46rem]">
            <caption className="sr-only">Registro de auditoria</caption>
            <thead>
              <tr>
                {["Quando", "Quem", "O que fez", "Registro", "Detalhes"].map((titulo) => (
                  <th key={titulo} scope="col" className={`${CELULA} border-b-2 font-bold`}>
                    {titulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {itens.map((linha) => (
                <tr key={linha.id}>
                  <th scope="row" className={`${CELULA} font-bold whitespace-nowrap`}>
                    {quando(linha.createdAt)}
                  </th>
                  <td data-rotulo="Quem" className={CELULA}>{linha.actor?.name ?? "Conta removida"}</td>
                  <td data-rotulo="O que fez" className={CELULA}>{ROTULO_DA_ACAO[linha.action] ?? linha.action}</td>
                  <td data-rotulo="Registro" className={`${CELULA} break-all`}>
                    {ROTULO_DA_ENTIDADE[linha.entityType] ?? linha.entityType} {linha.entityId}
                  </td>
                  <td data-rotulo="Detalhes" className={CELULA}>{descrever(linha.details)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </AreaRolavel>
      )}

      {paginas > 1 ? (
        <nav aria-label="Páginas" className="flex flex-wrap items-center gap-3">
          {pagina > 1 ? (
            <Link href={`/admin/auditoria?pagina=${pagina - 1}`} className={classesBotaoPequeno()}>
              ← Página anterior
            </Link>
          ) : null}
          <span>
            Página {pagina} de {paginas}
          </span>
          {pagina < paginas ? (
            <Link href={`/admin/auditoria?pagina=${pagina + 1}`} className={classesBotaoPequeno()}>
              Próxima página →
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}
