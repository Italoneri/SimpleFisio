import type { Metadata } from "next";
import Link from "next/link";
import { AreaRolavel } from "@/components/AreaRolavel";
import { classesBotaoPequeno } from "@/components/Botao";
import { CLASSES_CAMPO } from "@/components/Campo";
import { lerTexto } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";
import { lerStatus, listarLembretes, ROTULO_DO_ENVIO, ROTULO_DO_TIPO } from "@/features/lembretes/consulta";
import { formatDataCurta, formatHora, primeiroNome } from "@/lib/datas";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Lembretes" };

const CELULA = "border-b border-borda px-3 py-2 text-left align-top";
const NOME_DO_CANAL: Record<string, string> = {
  console: "Console (desenvolvimento)",
  webpush: "Notificação do aplicativo",
  sms: "SMS",
  whatsapp: "WhatsApp",
};

const quando = (data: Date): string => `${formatDataCurta(data)} às ${formatHora(data)}`;

export default async function PaginaLembretes({ searchParams }: PageProps<"/admin/lembretes">) {
  await requireStaff(["ADMIN"]);
  const parametros = await searchParams;
  const status = lerStatus(parametros.status);
  const pagina = Math.max(Number(lerTexto(parametros.pagina) ?? "1") || 1, 1);
  const { itens, total, paginas } = await listarLembretes({ pagina, status });

  const linkDaPagina = (numero: number): string => {
    const consulta = new URLSearchParams({ pagina: String(numero) });
    if (status) consulta.set("status", status);
    return `/admin/lembretes?${consulta.toString()}`;
  };

  return (
    <>
      <h1 className="text-2xl font-bold">Lembretes</h1>
      <p>
        Canal ativo: <strong>{NOME_DO_CANAL[env.NOTIFICATION_CHANNEL]}</strong>. Linhas em destaque: o paciente
        não tem como receber por este canal. Ligue para avisar.
      </p>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="status" className="font-bold">
            Situação do envio
          </label>
          <select
            id="status"
            name="status"
            defaultValue={status ?? ""}
            className={`${CLASSES_CAMPO} min-h-11 py-1 text-sm`}
          >
            <option value="">Todas</option>
            {Object.entries(ROTULO_DO_ENVIO).map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={classesBotaoPequeno("secundario")}>
          Filtrar
        </button>
      </form>

      <p>{total} registro(s).</p>

      {itens.length === 0 ? (
        <p>Nenhum lembrete registrado.</p>
      ) : (
        <AreaRolavel rotulo="Registro de envio dos lembretes">
          <table className="tabela-empilhada w-full border-collapse sm:min-w-[46rem]">
            <caption className="sr-only">Registro de envio dos lembretes</caption>
            <thead>
              <tr>
                {["Paciente", "Tipo", "Previsto para", "Enviado em", "Canal", "Situação", "Detalhe"].map((titulo) => (
                  <th key={titulo} scope="col" className={`${CELULA} border-b-2 font-bold`}>
                    {titulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {itens.map((lembrete) => {
                const semDestino = lembrete.status === "SEM_DESTINO";
                return (
                  <tr key={lembrete.id} className={semDestino ? "bg-perigo-claro" : undefined}>
                    <th scope="row" className={`${CELULA} font-bold`}>
                      {lembrete.patient.name ? primeiroNome(lembrete.patient.name) : "Paciente removido"}
                    </th>
                    <td data-rotulo="Tipo" className={CELULA}>{ROTULO_DO_TIPO[lembrete.kind]}</td>
                    <td data-rotulo="Previsto para" className={`${CELULA} whitespace-nowrap`}>{quando(lembrete.scheduledFor)}</td>
                    <td data-rotulo="Enviado em" className={`${CELULA} whitespace-nowrap`}>
                      {lembrete.sentAt ? quando(lembrete.sentAt) : "—"}
                    </td>
                    <td data-rotulo="Canal" className={CELULA}>{lembrete.channel ? NOME_DO_CANAL[lembrete.channel] : "—"}</td>
                    <td data-rotulo="Situação" className={`${CELULA} ${semDestino ? "font-bold text-perigo" : ""}`}>
                      {ROTULO_DO_ENVIO[lembrete.status]}
                    </td>
                    <td data-rotulo="Detalhe" className={CELULA}>{lembrete.error ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </AreaRolavel>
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
    </>
  );
}
