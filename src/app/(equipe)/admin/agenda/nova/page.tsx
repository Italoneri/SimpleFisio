import type { Metadata } from "next";
import Link from "next/link";
import { Campo, Selecao } from "@/components/Campo";
import { FormularioDeAcao } from "@/components/FormularioDeAcao";
import { agendarAction } from "@/features/agenda/actions";
import { lerDia } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";
import { obterClinica } from "@/features/configuracoes/clinica";
import { profissionaisAtivos } from "@/features/equipe/cadastro";
import { pacientesParaAgendar } from "@/features/pacientes/cadastro";
import { salasAtivas } from "@/features/salas/cadastro";

export const metadata: Metadata = { title: "Nova consulta" };

const DIAS_DA_SEMANA = [
  { valor: 1, rotulo: "Segunda" },
  { valor: 2, rotulo: "Terça" },
  { valor: 3, rotulo: "Quarta" },
  { valor: 4, rotulo: "Quinta" },
  { valor: 5, rotulo: "Sexta" },
  { valor: 6, rotulo: "Sábado" },
];

export default async function PaginaNovaConsulta({ searchParams }: PageProps<"/admin/agenda/nova">) {
  await requireStaff(["ADMIN"]);
  const dia = lerDia((await searchParams).dia);
  const [pacientes, profissionais, salas, clinica] = await Promise.all([
    pacientesParaAgendar(),
    profissionaisAtivos(),
    salasAtivas(),
    obterClinica(),
  ]);

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <h1 className="text-2xl font-bold">Nova consulta</h1>
      <p>Cada consulta dura {clinica.defaultDurationMinutes} minutos (ajuste em Configurações).</p>

      <FormularioDeAcao acao={agendarAction} rotuloDoBotao="Agendar" rotuloEnviando="Agendando…">
        <Selecao name="patientId" rotulo="Paciente" required defaultValue="">
          <option value="" disabled>
            Escolha o paciente
          </option>
          {pacientes.map((paciente) => (
            <option key={paciente.id} value={paciente.id}>
              {paciente.name}
            </option>
          ))}
        </Selecao>
        <Selecao name="professionalId" rotulo="Profissional" required defaultValue="">
          <option value="" disabled>
            Escolha o profissional
          </option>
          {profissionais.map((profissional) => (
            <option key={profissional.id} value={profissional.id}>
              {profissional.name}
            </option>
          ))}
        </Selecao>
        <Selecao name="roomId" rotulo="Sala (opcional)" defaultValue="">
          <option value="">Sem sala definida</option>
          {salas.map((sala) => (
            <option key={sala.id} value={sala.id}>
              {sala.name}
            </option>
          ))}
        </Selecao>
        <Campo name="dia" rotulo="Dia (ou primeiro dia da repetição)" type="date" defaultValue={dia} required />
        <Campo name="hora" rotulo="Horário" type="time" required />

        <fieldset className="flex flex-col gap-3 rounded-xl border-2 border-borda p-4">
          <legend className="px-2 text-lg font-bold">Repetir toda semana (opcional)</legend>
          <p>
            Para sessões recorrentes, marque os dias da semana e informe por quantas semanas. Se alguma data
            já estiver cheia, nenhuma consulta é criada.
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {DIAS_DA_SEMANA.map((diaDaSemana) => (
              <label key={diaDaSemana.valor} className="flex min-h-11 items-center gap-2">
                <input type="checkbox" name="diasDaSemana" value={diaDaSemana.valor} className="size-6" />
                {diaDaSemana.rotulo}
              </label>
            ))}
          </div>
          <Campo name="semanas" rotulo="Por quantas semanas" type="number" min={1} max={26} defaultValue={8} />
        </fieldset>
      </FormularioDeAcao>

      <Link href={`/admin/agenda?dia=${dia}`} className="font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Voltar para a agenda sem agendar
      </Link>
    </div>
  );
}
