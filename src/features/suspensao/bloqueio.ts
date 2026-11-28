import type { Intervalo } from "@/features/agenda/recorrencia";
import type { Tx } from "@/lib/db";

const encosta = (a: Intervalo, b: Intervalo): boolean => a.startsAt < b.endsAt && b.startsAt < a.endsAt;

/**
 * Inícios dos intervalos que encostam em uma suspensão de atendimento ativa. Roda dentro da
 * transação da agenda, depois de `travarAgenda`, para nenhuma consulta nascer num intervalo
 * suspenso enquanto a suspensão é confirmada.
 */
export async function horariosSuspensos(tx: Tx, intervalos: readonly Intervalo[]): Promise<Date[]> {
  if (intervalos.length === 0) return [];

  const ativas = await tx.serviceSuspension.findMany({
    where: {
      reopenedAt: null,
      OR: intervalos.map((i) => ({ startsAt: { lt: i.endsAt }, endsAt: { gt: i.startsAt } })),
    },
    select: { startsAt: true, endsAt: true },
    take: 200,
  });
  return intervalos
    .filter((intervalo) => ativas.some((suspensao) => encosta(intervalo, suspensao)))
    .map((intervalo) => intervalo.startsAt);
}
