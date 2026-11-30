import type { Metadata } from "next";
import Link from "next/link";
import { CamposDaNovaConsulta } from "@/components/CamposDaNovaConsulta";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { agendarAction } from "@/features/agenda/actions";
import { lerDia } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";
import { obterClinica } from "@/features/configuracoes/clinica";
import { pacientesParaAgendar } from "@/features/pacientes/cadastro";
import { suspensoesAtivasEntre } from "@/features/suspensao/suspender";
import { deLocalParaUtc, diaLocal, somarDias } from "@/lib/datas";

export const metadata: Metadata = { title: "Nova consulta" };

/** A repetição vai até 26 semanas; uma a mais cobre um primeiro dia escolhido para a semana que vem. */
const DIAS_COM_SUSPENSOES_NO_CALENDARIO = 27 * 7;

/** Em telas largas o calendário fica à direita, ao lado dos campos, e a mensagem e o botão à esquerda. */
const CLASSES_DO_FORMULARIO =
  "flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-x-8 lg:[&>button]:col-start-1 lg:[&>button]:self-start lg:[&>p]:col-start-1 lg:[&>p]:self-start";

export default async function PaginaNovaConsulta({ searchParams }: PageProps<"/admin/agenda/nova">) {
  await requireStaff(["ADMIN"]);
  const dia = lerDia((await searchParams).dia);
  const hoje = diaLocal(new Date());
  const [pacientes, clinica, suspensoes] = await Promise.all([
    pacientesParaAgendar(),
    obterClinica(),
    suspensoesAtivasEntre({
      inicio: deLocalParaUtc(hoje, "00:00"),
      fim: deLocalParaUtc(somarDias(hoje, DIAS_COM_SUSPENSOES_NO_CALENDARIO), "00:00"),
    }),
  ]);

  return (
    <div className="flex max-w-5xl flex-col gap-5">
      <h1 className="text-2xl font-bold">Nova consulta</h1>
      <p>Cada consulta dura {clinica.defaultDurationMinutes} minutos (ajuste em Configurações).</p>

      <FormularioDeAcao
        acao={agendarAction}
        rotuloDoBotao="Agendar"
        rotuloEnviando="Agendando…"
        className={CLASSES_DO_FORMULARIO}
      >
        <CamposDaNovaConsulta
          pacientes={pacientes}
          diaInicial={dia}
          hoje={hoje}
          duracaoMin={clinica.defaultDurationMinutes}
          suspensoes={suspensoes}
        />
      </FormularioDeAcao>

      <Link href={`/admin/agenda?dia=${dia}`} className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Voltar para a agenda sem agendar
      </Link>
    </div>
  );
}
