import type { Metadata } from "next";
import { BotaoLink } from "@/components/Botao";
import { CascaPaciente } from "@/components/CascaPaciente";
import { requirePatient } from "@/features/auth/http";

export const metadata: Metadata = { title: "Avaliação excluída" };

/** Fora do loading.tsx da lista: sem JavaScript o fallback do streaming nunca troca, então a exclusão termina aqui. */
export default async function PaginaAvaliacaoExcluida() {
  await requirePatient();
  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">Avaliação excluída.</h1>
      <p className="text-xl">A clínica não vai mais ver o que você respondeu.</p>
      <BotaoLink href="/historico">Voltar para o histórico</BotaoLink>
    </CascaPaciente>
  );
}
