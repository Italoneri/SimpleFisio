import type { Ator } from "@/features/agenda/consultas";
import { registrarAuditoria } from "@/features/auditoria/registrar";
import { db } from "@/lib/db";
import { err, ok, type Result } from "@/lib/result";

export type DadosDaClinica = {
  clinicName: string;
  /** E.164 */
  officialPhone: string;
  /** E.164. Nulo: a clínica não usa WhatsApp. */
  officialWhatsapp: string | null;
  whatsappGreeting: string | null;
  /** Antecedência de cada lembrete, em minutos (padrão: 24 h e 2 h). */
  reminderOffsetsMinutes: number[];
  patientSessionDays: number;
  defaultDurationMinutes: number;
  /** Quantos pacientes cada profissional atende ao mesmo tempo. */
  maxPatientsPerSlot: number;
};

export async function atualizarClinica(
  actor: Ator,
  dados: DadosDaClinica,
): Promise<Result<void, "proibido">> {
  if (actor.role !== "ADMIN") return err("proibido");

  await db.$transaction(async (tx) => {
    await tx.clinicSettings.update({ where: { id: "clinica" }, data: dados });
    await registrarAuditoria(tx, {
      actorUserId: actor.userId,
      action: "configuracoes.atualizar",
      entityType: "ClinicSettings",
      entityId: "clinica",
      details: {
        antecedencias: dados.reminderOffsetsMinutes.join(","),
        diasDeSessao: dados.patientSessionDays,
        duracao: dados.defaultDurationMinutes,
        pacientesPorHorario: dados.maxPatientsPerSlot,
      },
    });
  });
  return ok(undefined);
}
