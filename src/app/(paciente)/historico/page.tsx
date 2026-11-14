import type { Metadata } from "next";
import { CascaPaciente } from "@/components/CascaPaciente";
import { historico } from "@/features/agenda/consultas";
import { statusNoHistorico } from "@/features/agenda/rotulos";
import { requirePatient } from "@/features/auth/http";
import { formatDataPorExtenso } from "@/lib/datas";

export const metadata: Metadata = { title: "Histórico" };

/** RF03: lista de consultas passadas. Não é prontuário: só data, horário, profissional e situação. */
export default async function PaginaHistorico() {
  const session = await requirePatient();
  const consultas = await historico(session.patientId);

  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">Histórico</h1>
      <p className="text-lg">Suas consultas que já passaram, da mais recente para a mais antiga.</p>

      {consultas.length === 0 ? (
        <p className="text-2xl font-bold">Você ainda não tem consultas passadas.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {consultas.map((consulta) => (
            <li key={consulta.id} className="rounded-2xl border-2 border-borda bg-superficie p-4">
              <p className="text-xl leading-snug font-bold">{formatDataPorExtenso(consulta.startsAt)}</p>
              <p className="text-lg">com {consulta.professional.displayName}</p>
              <p className="mt-1 text-lg">
                Situação: <strong>{statusNoHistorico(consulta.status)}</strong>
              </p>
            </li>
          ))}
        </ul>
      )}
    </CascaPaciente>
  );
}
