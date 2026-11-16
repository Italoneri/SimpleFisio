import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { classesBotaoPequeno } from "@/components/Botao";
import { Campo } from "@/components/Campo";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { remarcarAction } from "@/features/agenda/actions";
import { consultaComDetalhes } from "@/features/agenda/consultas";
import { ROTULO_DA_RESPOSTA, ROTULO_DO_STATUS } from "@/features/agenda/rotulos";
import { STATUS_ATIVOS } from "@/features/agenda/status";
import { requireStaff } from "@/features/auth/http";
import { diaLocal, formatDataPorExtenso, horaLocal } from "@/lib/datas";

export const metadata: Metadata = { title: "Consulta" };

export default async function PaginaConsulta({ params }: PageProps<"/admin/agenda/[id]">) {
  const session = await requireStaff(["ADMIN"]);
  const { id } = await params;
  const consulta = await consultaComDetalhes(session, id);
  if (!consulta) notFound();

  const ativa = STATUS_ATIVOS.includes(consulta.status);
  const dia = diaLocal(consulta.startsAt);

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-bold">Consulta de {consulta.patient.name ?? "paciente removido"}</h1>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
        <dt className="font-bold">Quando</dt>
        <dd>{formatDataPorExtenso(consulta.startsAt)}</dd>
        <dt className="font-bold">Profissional</dt>
        <dd>{consulta.professional.name}</dd>
        <dt className="font-bold">Sala</dt>
        <dd>{consulta.room?.name ?? "Sem sala definida"}</dd>
        <dt className="font-bold">Situação</dt>
        <dd>{ROTULO_DO_STATUS[consulta.status]}</dd>
        <dt className="font-bold">Resposta do paciente</dt>
        <dd>{consulta.patientResponse ? ROTULO_DA_RESPOSTA[consulta.patientResponse] : "Sem resposta"}</dd>
        <dt className="font-bold">Série</dt>
        <dd>{consulta.seriesId ? "Faz parte de uma série recorrente" : "Consulta avulsa"}</dd>
      </dl>

      {ativa ? (
        <>
          <section aria-labelledby="remarcar" className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
            <h2 id="remarcar" className="text-lg font-bold">
              Remarcar
            </h2>
            <p>O paciente recebe um aviso com o novo dia e horário.</p>
            <FormularioDeAcao acao={remarcarAction} rotuloDoBotao="Remarcar" rotuloEnviando="Remarcando…">
              <input type="hidden" name="id" value={consulta.id} />
              <Campo name="dia" rotulo="Novo dia" type="date" defaultValue={dia} required />
              <Campo
                name="hora"
                rotulo="Novo horário"
                type="time"
                defaultValue={horaLocal(consulta.startsAt)}
                required
              />
            </FormularioDeAcao>
          </section>

          <Link href={`/admin/agenda/${consulta.id}/cancelar`} className={classesBotaoPequeno("perigo")}>
            Cancelar esta consulta…
          </Link>
        </>
      ) : (
        <p>Esta consulta não pode mais ser remarcada nem cancelada.</p>
      )}

      <Link href={`/admin/agenda?dia=${dia}`} className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Voltar para a agenda
      </Link>
    </div>
  );
}
