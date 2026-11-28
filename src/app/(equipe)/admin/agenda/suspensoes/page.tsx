import type { Metadata } from "next";
import Link from "next/link";
import { AreaRolavel } from "@/components/AreaRolavel";
import { classesBotaoPequeno } from "@/components/Botao";
import { requireStaff } from "@/features/auth/http";
import { descreverSuspensao } from "@/features/suspensao/regras";
import { listarSuspensoes } from "@/features/suspensao/suspender";

export const metadata: Metadata = { title: "Atendimento suspenso" };

const CELULA = "border-b border-borda px-3 py-2 text-left align-top";

type Suspensao = Awaited<ReturnType<typeof listarSuspensoes>>[number];

function situacao(suspensao: Suspensao, agora: Date): string {
  if (suspensao.reopenedAt) return "Reaberto";
  return suspensao.endsAt > agora ? "Suspenso" : "Já passou";
}

function TabelaDeSuspensoes({ titulo, suspensoes, agora }: { titulo: string; suspensoes: Suspensao[]; agora: Date }) {
  if (suspensoes.length === 0) return <p>Nenhuma.</p>;
  return (
    <AreaRolavel rotulo={titulo}>
      <table className="tabela-empilhada w-full border-collapse sm:min-w-[40rem]">
        <caption className="sr-only">{titulo}</caption>
        <thead>
          <tr>
            {["Quando", "Consultas canceladas", "Situação", "Ações"].map((coluna) => (
              <th key={coluna} scope="col" className={`${CELULA} border-b-2 font-bold`}>
                {coluna}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {suspensoes.map((suspensao) => (
            <tr key={suspensao.id}>
              <th scope="row" className={`${CELULA} font-bold`}>
                {descreverSuspensao(suspensao)}
              </th>
              <td data-rotulo="Consultas canceladas" className={CELULA}>
                {suspensao._count.appointments}
              </td>
              <td data-rotulo="Situação" className={CELULA}>
                {situacao(suspensao, agora)}
              </td>
              <td className={CELULA}>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/admin/agenda/suspensoes/${suspensao.id}`} className={classesBotaoPequeno("primario")}>
                    Ver avisos
                  </Link>
                  {suspensao.reopenedAt ? null : (
                    <Link
                      href={`/admin/agenda/suspensoes/${suspensao.id}/reabrir`}
                      className={classesBotaoPequeno("secundario")}
                    >
                      Reabrir
                    </Link>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </AreaRolavel>
  );
}

export default async function PaginaSuspensoes() {
  await requireStaff(["ADMIN"]);
  const suspensoes = await listarSuspensoes();
  const agora = new Date();
  const futuras = suspensoes.filter((s) => s.endsAt > agora).reverse();
  const passadas = suspensoes.filter((s) => s.endsAt <= agora);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Atendimento suspenso</h1>
        <Link href="/admin/agenda/suspender" className={classesBotaoPequeno("primario")}>
          Suspender atendimento
        </Link>
      </div>

      <h2 className="text-xl font-bold">Próximas</h2>
      <TabelaDeSuspensoes titulo="Suspensões próximas" suspensoes={futuras} agora={agora} />

      <h2 className="text-xl font-bold">Anteriores</h2>
      <TabelaDeSuspensoes titulo="Suspensões anteriores" suspensoes={passadas} agora={agora} />
    </>
  );
}
