import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AreaRolavel } from "@/components/AreaRolavel";
import { classesBotaoPequeno } from "@/components/Botao";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { requireStaff } from "@/features/auth/http";
import { jaLigueiAction } from "@/features/suspensao/actions";
import { avisosDaSuspensao, type AvisoDoPaciente, type ListaDeAvisos } from "@/features/suspensao/avisos";
import { descreverSuspensao, type SituacaoDoAviso } from "@/features/suspensao/regras";
import { formatDataCurta, formatHora } from "@/lib/datas";
import { formatPhoneDisplay } from "@/lib/telefone";

export const metadata: Metadata = { title: "Avisos da suspensão" };

const CELULA = "border-b border-borda px-3 py-2 text-left align-top";

const TITULO_DA_LISTA: Record<SituacaoDoAviso, string> = {
  precisa_ligar: "Precisa ligar",
  enviando: "Enviando…",
  enviado: "Enviado, ainda não visto",
  ciente: "Ciente",
  avisado_por_telefone: "Avisado por telefone",
  nao_enviado: "Não enviado",
};

/** Listas em que a recepção ainda pode precisar ligar. */
const COM_LIGACAO: readonly SituacaoDoAviso[] = ["precisa_ligar", "enviado"];

function Telefones({ aviso }: { aviso: AvisoDoPaciente }) {
  if (aviso.telefones.length === 0) return <>Sem telefone</>;
  // Mesmo formato para o paciente e para cada responsável: quem é, o número embaixo e o "Ligar"
  // sempre na mesma coluna, tenha a linha um telefone ou vários.
  return (
    <ul className="flex flex-col divide-y divide-borda">
      {aviso.telefones.map((telefone) => {
        const quem = telefone.nome ?? "o paciente";
        return (
          <li key={telefone.phone} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
            <span className="flex min-w-0 flex-col">
              <span className="text-sm text-texto-suave">
                {telefone.nome ? `Responsável: ${telefone.nome}` : "Próprio paciente"}
              </span>
              <span className="whitespace-nowrap">{formatPhoneDisplay(telefone.phone)}</span>
            </span>
            <a
              href={`tel:${telefone.phone}`}
              aria-label={`Ligar para ${quem}`}
              className={classesBotaoPequeno("secundario")}
            >
              Ligar
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function LinhaDoAviso({ aviso, suspensionId, comLigacao }: { aviso: AvisoDoPaciente; suspensionId: string; comLigacao: boolean }) {
  return (
    <tr>
      <th scope="row" className={`${CELULA} font-bold`}>
        {aviso.nomeDoPaciente}
      </th>
      <td data-rotulo="Consulta cancelada" className={`${CELULA} whitespace-nowrap`}>
        {aviso.consultas.map((startsAt) => `${formatDataCurta(startsAt)} às ${formatHora(startsAt)}`).join("; ")}
      </td>
      <td data-rotulo="Telefones" className={CELULA}>
        <Telefones aviso={aviso} />
      </td>
      <td data-rotulo={comLigacao ? undefined : "Motivo"} className={CELULA}>
        {comLigacao ? (
          <FormularioDeAcao acao={jaLigueiAction} rotuloDoBotao="Já liguei" rotuloEnviando="Registrando…" compacto>
            <input type="hidden" name="reminderId" value={aviso.reminderId} />
            <input type="hidden" name="suspensionId" value={suspensionId} />
          </FormularioDeAcao>
        ) : (
          (aviso.motivo ?? "—")
        )}
      </td>
    </tr>
  );
}

function Lista({ lista, suspensionId }: { lista: ListaDeAvisos; suspensionId: string }) {
  const titulo = TITULO_DA_LISTA[lista.situacao];
  const comLigacao = COM_LIGACAO.includes(lista.situacao);
  const destaque = lista.situacao === "precisa_ligar" ? "rounded-xl border-4 border-perigo p-3" : "";
  return (
    <section aria-labelledby={`lista-${lista.situacao}`} className={`flex flex-col gap-3 ${destaque}`.trim()}>
      <h2 id={`lista-${lista.situacao}`} className="text-xl font-bold">
        {titulo} ({lista.avisos.length})
      </h2>
      <AreaRolavel rotulo={titulo}>
        <table className="tabela-empilhada w-full border-collapse sm:min-w-[40rem]">
          <caption className="sr-only">{titulo}</caption>
          <thead>
            <tr>
              {["Paciente", "Consulta cancelada", "Telefones", comLigacao ? "Ação" : "Motivo"].map((coluna) => (
                <th key={coluna} scope="col" className={`${CELULA} border-b-2 font-bold`}>
                  {coluna}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lista.avisos.map((aviso) => (
              <LinhaDoAviso key={aviso.reminderId} aviso={aviso} suspensionId={suspensionId} comLigacao={comLigacao} />
            ))}
          </tbody>
        </table>
      </AreaRolavel>
    </section>
  );
}

type DiaDoLote = { id: string; startsAt: Date; endsAt: Date; reopenedAt: Date | null };

/** Os dias suspensos junto, cada um com o seu "Reabrir": a clínica pode voltar a atender num deles só. */
function DiasDoLote({ lote }: { lote: readonly DiaDoLote[] }) {
  return (
    <ul className="flex flex-col gap-2" aria-label="Dias suspensos">
      {lote.map((dia) => (
        <li key={dia.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <strong>{descreverSuspensao(dia)}</strong>
          {dia.reopenedAt ? (
            <span>Reaberto</span>
          ) : (
            <Link
              href={`/admin/agenda/suspensoes/${dia.id}/reabrir`}
              aria-label={`Reabrir ${descreverSuspensao(dia)}`}
              className={classesBotaoPequeno("secundario")}
            >
              Reabrir
            </Link>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Quem já sabe da suspensão e para quem a recepção precisa ligar. Sem atualização automática. */
export default async function PaginaAvisosDaSuspensao({ params }: PageProps<"/admin/agenda/suspensoes/[id]">) {
  await requireStaff(["ADMIN"]);
  const { id } = await params;
  const tela = await avisosDaSuspensao(id);
  if (!tela) notFound();

  const { suspensao, lote, listas, total } = tela;
  const comAvisos = listas.filter((lista) => lista.avisos.length > 0);
  const variosDias = lote.length > 1;

  return (
    <>
      <h1 className="text-2xl font-bold">Atendimento suspenso</h1>
      {variosDias ? (
        <DiasDoLote lote={lote} />
      ) : (
        <p className="text-lg">
          <strong>{descreverSuspensao(suspensao)}</strong>
          {suspensao.reopenedAt ? ". Reaberto: novas marcações estão liberadas." : "."}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Link href={`/admin/agenda/suspensoes/${suspensao.id}`} className={classesBotaoPequeno("primario")}>
          Atualizar
        </Link>
        {variosDias || suspensao.reopenedAt ? null : (
          <Link href={`/admin/agenda/suspensoes/${suspensao.id}/reabrir`} className={classesBotaoPequeno("secundario")}>
            Reabrir
          </Link>
        )}
        <Link href="/admin/agenda/suspensoes" className={classesBotaoPequeno("secundario")}>
          Todas as suspensões
        </Link>
      </div>

      {total === 0 ? (
        <p>Nenhum paciente tinha consulta {variosDias ? "nestes horários" : "neste horário"}, então ninguém precisou ser avisado.</p>
      ) : (
        <>
          <ul className="flex flex-wrap gap-x-5 gap-y-1" aria-label="Contagem por situação">
            {listas.map((lista) => (
              <li key={lista.situacao}>
                {TITULO_DA_LISTA[lista.situacao]}: <strong>{lista.avisos.length}</strong>
              </li>
            ))}
          </ul>
          <p>
            “Enviado” quer dizer que o serviço de notificação do celular aceitou o aviso, não que ele apareceu. Celular
            desligado ou sem internet por mais de 24 horas perde o aviso, e nenhuma notificação confirma a leitura.
            “Ciente” só aparece quando o paciente abre o aplicativo.
          </p>
          {comAvisos.map((lista) => (
            <Lista key={lista.situacao} lista={lista} suspensionId={suspensao.id} />
          ))}
        </>
      )}
    </>
  );
}
