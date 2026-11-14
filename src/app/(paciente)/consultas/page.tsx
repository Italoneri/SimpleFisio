import type { Metadata } from "next";
import { CascaPaciente } from "@/components/CascaPaciente";
import { BotaoLigar } from "@/components/ContatosDaClinica";
import { consultasFuturas } from "@/features/agenda/consultas";
import { requirePatient } from "@/features/auth/http";
import { formatDataPorExtenso } from "@/lib/datas";

export const metadata: Metadata = { title: "Minhas consultas" };

export default async function PaginaConsultas() {
  const session = await requirePatient();
  const consultas = await consultasFuturas(session.patientId);

  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">Minhas consultas</h1>

      {consultas.length === 0 ? (
        <p className="text-2xl font-bold">Você não tem consulta marcada.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {consultas.map((consulta) => (
            <li key={consulta.id} className="rounded-2xl border-2 border-borda bg-superficie p-4">
              <p className="text-2xl leading-snug font-bold">{formatDataPorExtenso(consulta.startsAt)}</p>
              <p className="text-lg">com {consulta.professional.displayName}</p>
            </li>
          ))}
        </ul>
      )}

      <p className="text-lg">Para marcar ou mudar uma consulta, ligue para a clínica.</p>
      <BotaoLigar variante="secundario" />
    </CascaPaciente>
  );
}
