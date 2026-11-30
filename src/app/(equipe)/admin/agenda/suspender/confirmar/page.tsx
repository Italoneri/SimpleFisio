import type { Metadata } from "next";
import Link from "next/link";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { lerTexto } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";
import { suspenderAction } from "@/features/suspensao/actions";
import type { Intervalo } from "@/features/agenda/recorrencia";
import { descreverSuspensao, MENSAGEM_DO_INTERVALO, validarDias, type EntradaDosDias } from "@/features/suspensao/regras";
import { previaDaSuspensao, type PreviaDaSuspensao } from "@/features/suspensao/suspender";
import { diaLocal, formatDataCurta, formatHora } from "@/lib/datas";

export const metadata: Metadata = { title: "Confirmar suspensão" };

const LINK = "inline-flex min-h-11 items-center font-bold text-primaria-forte underline";

const plural = (n: number, um: string, varios: string): string => `${n} ${n === 1 ? um : varios}`;

const comoLista = (parametro: string | string[] | undefined): string[] =>
  parametro === undefined ? [] : [parametro].flat();

/** Os mesmos parâmetros da escolha, para voltar sem perder os dias marcados. */
function enderecoDaEscolha(entrada: EntradaDosDias): string {
  const parametros = new URLSearchParams([
    ...entrada.dias.map((dia) => ["dia", dia]),
    ["das", entrada.das],
    ["as", entrada.as],
  ]);
  return `/admin/agenda/suspender?${parametros.toString()}`;
}

function DiasSuspensos({ intervalos }: { intervalos: readonly Intervalo[] }) {
  if (intervalos.length === 1) {
    return (
      <p className="text-lg">
        <strong>{descreverSuspensao(intervalos[0])}</strong>. Consultas que já começaram não são canceladas.
      </p>
    );
  }
  return (
    <>
      <p className="text-lg">
        <strong>{intervalos.length} dias</strong>. Consultas que já começaram não são canceladas.
      </p>
      <ul className="flex list-disc flex-col gap-1 pl-6">
        {intervalos.map((intervalo) => (
          <li key={intervalo.startsAt.toISOString()}>{descreverSuspensao(intervalo)}</li>
        ))}
      </ul>
    </>
  );
}

function ResumoDaPrevia({ previa }: { previa: PreviaDaSuspensao }) {
  if (previa.consultas.length === 0) {
    return <p>Nenhuma consulta marcada nestes horários. A suspensão impede novas marcações até alguém reabrir.</p>;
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
  const entrada: EntradaDosDias = {
    dias: comoLista(parametros.dia),
    das: lerTexto(parametros.das) ?? "",
    as: lerTexto(parametros.as) ?? "",
  };
  const voltar = enderecoDaEscolha(entrada);
  const intervalos = validarDias(entrada, new Date());

  if (!intervalos.ok) {
    return (
      <div className="flex max-w-2xl flex-col gap-5">
        <h1 className="text-2xl font-bold">Suspender atendimento</h1>
        <p role="alert" className="rounded-lg border-2 border-perigo bg-perigo-claro px-4 py-3 font-semibold">
          {MENSAGEM_DO_INTERVALO[intervalos.error]}
        </p>
        <Link href={voltar} className={LINK}>
          Voltar e corrigir
        </Link>
      </div>
    );
  }

  const previa = await previaDaSuspensao(intervalos.value);

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-bold">Suspender o atendimento?</h1>
      <DiasSuspensos intervalos={intervalos.value} />

      <ResumoDaPrevia previa={previa} />

      <FormularioDeAcao
        acao={suspenderAction}
        rotuloDoBotao="Confirmar e avisar os pacientes"
        rotuloEnviando="Suspendendo…"
        variante="perigo"
      >
        {intervalos.value.map((intervalo) => (
          <input key={intervalo.startsAt.toISOString()} type="hidden" name="dia" value={diaLocal(intervalo.startsAt)} />
        ))}
        <input type="hidden" name="das" value={entrada.das} />
        <input type="hidden" name="as" value={entrada.as} />
      </FormularioDeAcao>

      <Link href={voltar} className={LINK}>
        Voltar
      </Link>
    </div>
  );
}
