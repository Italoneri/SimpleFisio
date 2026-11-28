import type { AppointmentStatus } from "@/generated/prisma/client";

type Contexto = { agora: Date; startsAt: Date };
type Regra = (ctx: Contexto) => boolean;

export const STATUS_ATIVOS: AppointmentStatus[] = ["AGENDADA", "CONFIRMADA"];

const sempre: Regra = () => true;
const depoisDoInicio: Regra = ({ agora, startsAt }) => agora >= startsAt;

// A recepção faz todas as transições. AGENDADA → CONFIRMADA → REALIZADA / FALTOU / CANCELADA.
// REALIZADA ↔ FALTOU existe para corrigir um registro feito por engano.
const TRANSICOES: Partial<Record<AppointmentStatus, Partial<Record<AppointmentStatus, Regra>>>> = {
  AGENDADA: { CONFIRMADA: sempre, REALIZADA: depoisDoInicio, FALTOU: depoisDoInicio, CANCELADA: sempre },
  CONFIRMADA: { REALIZADA: depoisDoInicio, FALTOU: depoisDoInicio, CANCELADA: sempre },
  REALIZADA: { FALTOU: sempre },
  FALTOU: { REALIZADA: sempre },
};

export function podeTransicionar(de: AppointmentStatus, para: AppointmentStatus, ctx: Contexto): boolean {
  return TRANSICOES[de]?.[para]?.(ctx) ?? false;
}
