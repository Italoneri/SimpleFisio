import { beforeEach, describe, expect, it } from "vitest";
import { criarConsulta, remarcarConsulta, type Ator } from "@/features/agenda/consultas";
import { somarMinutos } from "@/lib/datas";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, criarPaciente, criarProfissional, resetDb } from "@/test/db";

const HORA = 60;
const HORARIO_A = new Date("2026-11-20T17:00:00Z");
const HORARIO_B = new Date("2026-11-21T17:00:00Z");
const MARCADA_EM = somarMinutos(HORARIO_A, -72 * HORA);

describe("avisos de remarcação", () => {
  let admin: Ator;
  let consultaId: string;

  const avisosDeRemarcacao = () => db.reminder.count({ where: { kind: "REMARCADA" } });

  async function remarcar(para: Date, horasDepois: number): Promise<void> {
    const resultado = await remarcarConsulta(admin, consultaId, para, somarMinutos(MARCADA_EM, horasDepois * HORA));
    if (!resultado.ok) throw new Error("remarcação deveria funcionar");
  }

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    admin = { userId: (await criarAdmin()).id, role: "ADMIN" };
    const patientId = (await criarPaciente("Maria das Dores", "+5562900000001")).id;
    const professionalId = (await criarProfissional()).id;
    const marcada = await criarConsulta(admin, { patientId, professionalId, startsAt: HORARIO_A }, MARCADA_EM);
    if (!marcada.ok) throw new Error("consulta deveria ter sido criada");
    consultaId = marcada.value.id;
  });

  it("avisa de novo quando a consulta volta para um horário que já tinha sido usado", async () => {
    await remarcar(HORARIO_B, 1);
    await remarcar(HORARIO_A, 2);
    await remarcar(HORARIO_B, 3);

    expect(await avisosDeRemarcacao()).toBe(3);
  });

  it("não avisa nem muda nada quando o horário novo é igual ao atual", async () => {
    await remarcar(HORARIO_B, 1);
    await remarcar(HORARIO_B, 2);

    expect(await avisosDeRemarcacao()).toBe(1);
    expect(await db.auditLog.count({ where: { action: "consulta.remarcar" } })).toBe(1);
    expect(await db.appointment.findUniqueOrThrow({ where: { id: consultaId } })).toMatchObject({
      startsAt: HORARIO_B,
      scheduledAt: somarMinutos(MARCADA_EM, 1 * HORA),
    });
  });
});
