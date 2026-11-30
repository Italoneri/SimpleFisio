import type { Metadata } from "next";
import Link from "next/link";
import { classesBotao } from "@/components/Botao";
import { CamposDaSuspensao } from "@/components/CamposDaSuspensao";
import { lerDia, lerTexto } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";
import { consultasAtivasEntre, suspensoesAtivasEntre } from "@/features/suspensao/suspender";
import { deLocalParaUtc, diaLocal, somarDias } from "@/lib/datas";

export const metadata: Metadata = { title: "Suspender atendimento" };

/** Até onde o calendário conta as consultas e marca os dias já suspensos. */
const DIAS_NO_CALENDARIO = 183;

/** Em telas largas o calendário fica à direita, e o botão à esquerda, embaixo dos campos. */
const CLASSES_DO_FORMULARIO =
  "flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-x-8 lg:[&>button]:col-start-1 lg:[&>button]:self-start";

const comoLista = (parametro: string | string[] | undefined): string[] =>
  parametro === undefined ? [] : [parametro].flat();

/** Dias da URL que existem de verdade; lerDia troca o inválido por hoje, aqui ele só some. */
const diasValidos = (parametro: string | string[] | undefined, agora: Date): string[] =>
  comoLista(parametro).filter((dia) => lerDia(dia, agora) === dia);

/** Escolha dos dias e do horário. A confirmação, com a lista do que será cancelado, fica em página própria. */
export default async function PaginaSuspender({ searchParams }: PageProps<"/admin/agenda/suspender">) {
  await requireStaff(["ADMIN"]);
  const parametros = await searchParams;
  const agora = new Date();
  const hoje = diaLocal(agora);
  const dias = diasValidos(parametros.dia, agora);
  const periodo = {
    inicio: deLocalParaUtc(hoje, "00:00"),
    fim: deLocalParaUtc(somarDias(hoje, DIAS_NO_CALENDARIO), "00:00"),
  };
  const [consultas, suspensoes] = await Promise.all([
    consultasAtivasEntre({ inicio: agora, fim: periodo.fim }),
    suspensoesAtivasEntre(periodo),
  ]);

  return (
    <div className="flex max-w-5xl flex-col gap-5">
      <h1 className="text-2xl font-bold">Suspender atendimento</h1>
      <p>
        Toque no calendário os dias sem atendimento e escolha o horário. As consultas desses horários que ainda não
        começaram são canceladas, e cada paciente recebe um aviso só, mesmo com consulta em vários dias. Antes de
        confirmar, você vê a lista do que será cancelado.
      </p>

      {/* GET: a página de confirmação só mostra a prévia; nada é gravado até o próximo botão. */}
      <form method="get" action="/admin/agenda/suspender/confirmar" className={CLASSES_DO_FORMULARIO}>
        <CamposDaSuspensao
          hoje={hoje}
          agora={agora}
          diasIniciais={dias}
          dasInicial={lerTexto(parametros.das) ?? ""}
          asInicial={lerTexto(parametros.as) ?? ""}
          consultas={consultas}
          suspensoes={suspensoes}
        />
        <button type="submit" className={classesBotao("primario")}>
          Ver o que será cancelado
        </button>
      </form>

      <Link
        href={`/admin/agenda?dia=${dias[0] ?? hoje}`}
        className="inline-flex min-h-11 items-center font-bold text-primaria-forte underline"
      >
        Voltar para a agenda
      </Link>
    </div>
  );
}
