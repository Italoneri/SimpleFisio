import type { Metadata } from "next";
import { CascaPaciente } from "@/components/CascaPaciente";
import { BotaoLigar } from "@/components/ContatosDaClinica";
import { requirePatient } from "@/features/auth/http";

export const metadata: Metadata = { title: "Avisamos a clínica" };

export default async function PaginaAvisamos() {
  await requirePatient();

  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">Avisamos a clínica</h1>
      <p className="text-xl">Para marcar outro dia, ligue:</p>
      <BotaoLigar />
    </CascaPaciente>
  );
}
