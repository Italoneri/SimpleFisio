import { redirect } from "next/navigation";
import { z } from "zod";
import type { PatientSession } from "@/features/auth/sessao";
import { buscarPaciente } from "@/features/pacientes/cadastro";
import { primeiroNome } from "@/lib/datas";

const idDaConsulta = z.string().min(1).max(40);

/** O `id` da rota, ou de volta para `voltarPara` quando não parece um id. */
export async function idDaRota(
  params: Promise<{ id: string }>,
  voltarPara: "/inicio" | "/historico" = "/inicio",
): Promise<string> {
  const lido = idDaConsulta.safeParse((await params).id);
  if (!lido.success) redirect(voltarPara);
  return lido.data;
}

/** Primeiro nome do paciente quando quem responde é um responsável; `null` quando o próprio paciente responde. */
export async function nomeDoPacienteViaResponsavel(session: PatientSession): Promise<string | null> {
  const paciente = await buscarPaciente(session.patientId);
  if (!paciente || session.verifiedPhone === paciente.phone) return null;
  return primeiroNome(paciente.name ?? "");
}

export function tituloDaAvaliacao(nomeViaResponsavel: string | null): string {
  return nomeViaResponsavel ? `Como foi a consulta de ${nomeViaResponsavel}?` : "Como foi sua consulta?";
}
