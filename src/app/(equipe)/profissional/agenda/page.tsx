import type { Metadata } from "next";
import { AgendaDaEquipe } from "@/components/AgendaDaEquipe";
import { lerDia, lerVisao } from "@/features/agenda/periodo";
import { requireStaff } from "@/features/auth/http";

export const metadata: Metadata = { title: "Minha agenda" };

export default async function PaginaAgendaDoProfissional({ searchParams }: PageProps<"/profissional/agenda">) {
  const session = await requireStaff(["PROFISSIONAL"]);
  const parametros = await searchParams;

  return (
    <>
      <h1 className="text-2xl font-bold">Minha agenda</h1>
      <p>Depois do horário da consulta, marque se ela foi realizada ou se o paciente faltou.</p>
      <AgendaDaEquipe
        caminho="/profissional/agenda"
        perfil="PROFISSIONAL"
        dia={lerDia(parametros.dia)}
        visao={lerVisao(parametros.visao)}
        professionalId={session.userId}
      />
    </>
  );
}
