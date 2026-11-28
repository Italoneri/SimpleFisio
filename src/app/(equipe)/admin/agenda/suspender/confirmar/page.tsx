import type { Metadata } from "next";
import Link from "next/link";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { lerTexto } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";
import { suspenderAction } from "@/features/suspensao/actions";
import { descreverSuspensao, MENSAGEM_DO_INTERVALO, validarIntervalo, type EntradaDoIntervalo } from "@/features/suspensao/regras";
import { previaDaSuspensao, type PreviaDaSuspensao } from "@/features/suspensao/suspender";
import { formatDataCurta, formatHora } from "@/lib/datas";

export const metadata: Metadata = { title: "Confirmar suspensão" };

const LINK = "inline-flex min-h-11 items-center font-bold text-primaria-forte underline";

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;

function ResumoDaPrevia({ previa }: { previa: PreviaDaSuspensao }) {
  if (previa.consultas.length === 0) {
    return <p>Nenhuma consulta marcada neste horário. A suspensão impede novas marcações até alguém reabrir.</p>;
  }
  return (
    <>
      <p className="text-lg font-bold">
        {plural(previa.consultas.length, "consulta", "consultas")}, {plural(previa.pacientes, "paciente", "pacientes")}.
      </p>
      {previa.semLembretes > 0 ? (
        <p className="rounded-lg border-2 border-perigo bg-perigo-claro px-4 py-3 font-semibold">
          {plural(previa.semLembretes, "paciente não ativou", "pacientes não ativaram")} os lembretes no celular.
          Depois de confirmar, a tela de avisos mostra para quem ligar.
        </p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {previa.consultas.map((consulta) => (
          <li key={consulta.id} className="rounded-lg border-2 border-borda px-4 py-2">
            <strong>{consulta.patient.name ?? "Paciente removido"}</strong>, {formatDataCurta(consulta.startsAt)} às{" "}
            {formatHora(consulta.startsAt)}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Confirmação em página própria, sem pop-up. A lista é uma prévia: confirmar recalcula tudo. */
export default async function PaginaConfirmarSuspensao({ searchParams }: PageProps<"/admin/agenda/suspender/confirmar">) {
  await requireStaff(["ADMIN"]);
  const parametros = await searchParams;
  const entrada: EntradaDoIntervalo = {
    dia: lerTexto(parametros.dia) ?? "",
    das: lerTexto(parametros.das) ?? "",
    as: lerTexto(parametros.as) ?? "",
  };
  const voltar = `/admin/agenda/suspender?${new URLSearchParams(entrada).toString()}`;
  const intervalo = validarIntervalo(entrada, new Date());

  if (!intervalo.ok) {
    return (
      <div className="flex max-w-2xl flex-col gap-5">
        <h1 className="text-2xl font-bold">Suspender atendimento</h1>
        <p role="alert" className="rounded-lg border-2 border-perigo bg-perigo-claro px-4 py-3 font-semibold">
          {MENSAGEM_DO_INTERVALO[intervalo.error]}
        </p>
        <Link href={voltar} className={LINK}>
          Voltar e corrigir
        </Link>
      </div>
    );
  }

  const previa = await previaDaSuspensao(intervalo.value);

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-bold">Suspender o atendimento?</h1>
      <p className="text-lg">
        <strong>{descreverSuspensao(intervalo.value)}</strong>. Consultas que já começaram não são canceladas.
      </p>

      <ResumoDaPrevia previa={previa} />

      <FormularioDeAcao
        acao={suspenderAction}
        rotuloDoBotao="Confirmar e avisar os pacientes"
        rotuloEnviando="Suspendendo…"
        variante="perigo"
      >
        <input type="hidden" name="dia" value={entrada.dia} />
        <input type="hidden" name="das" value={entrada.das} />
        <input type="hidden" name="as" value={entrada.as} />
      </FormularioDeAcao>

      <Link href={voltar} className={LINK}>
        Voltar
      </Link>
    </div>
  );
}
