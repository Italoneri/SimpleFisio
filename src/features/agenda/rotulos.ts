import type { AppointmentStatus, PatientResponse } from "@/generated/prisma/client";

export const ROTULO_DO_STATUS: Record<AppointmentStatus, string> = {
  AGENDADA: "Agendada",
  CONFIRMADA: "Confirmada",
  REALIZADA: "Realizada",
  FALTOU: "Faltou",
  CANCELADA: "Cancelada",
};

export const ROTULO_DA_RESPOSTA: Record<PatientResponse, string> = {
  VAI: "Vai comparecer",
  NAO_VAI: "Não vai poder ir",
};

/** Texto do histórico do paciente. Consulta passada sem registro aparece como "Sem registro". */
export function statusNoHistorico(status: AppointmentStatus): string {
  const ativa = status === "AGENDADA" || status === "CONFIRMADA";
  return ativa ? "Sem registro" : ROTULO_DO_STATUS[status];
}
