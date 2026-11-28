import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { criarAdmin, criarPaciente, resetDb } from "@/test/db";

const h = (hora: string): Date => new Date(`2026-11-20T${hora}:00Z`);

type Base = { patientId: string; createdById: string };

async function base(): Promise<Base> {
  const [admin, paciente] = await Promise.all([criarAdmin(), criarPaciente()]);
  return { patientId: paciente.id, createdById: admin.id };
}

describe("restrições de conflito no banco", () => {
  beforeEach(resetDb);

  it("recusa o mesmo paciente em horários que se sobrepõem", async () => {
    const dados = await base();
    await db.appointment.create({ data: { ...dados, startsAt: h("17:00"), endsAt: h("17:50") } });

    await expect(
      db.appointment.create({ data: { ...dados, startsAt: h("17:30"), endsAt: h("18:20") } }),
    ).rejects.toThrow(/appointment_patient_no_overlap|23P01/);
  });

  it("aceita pacientes diferentes no mesmo horário, sem limite", async () => {
    const dados = await base();
    const outros = await Promise.all(
      Array.from({ length: 9 }, (_, i) => criarPaciente(`Paciente ${i}`, `+556290000010${i}`)),
    );
    await db.appointment.createMany({
      data: [dados.patientId, ...outros.map((p) => p.id)].map((patientId) => ({
        ...dados,
        patientId,
        startsAt: h("17:00"),
        endsAt: h("17:50"),
      })),
    });

    expect(await db.appointment.count()).toBe(10);
  });

  it("aceita consultas encostadas uma na outra", async () => {
    const dados = await base();
    await db.appointment.create({ data: { ...dados, startsAt: h("17:00"), endsAt: h("17:50") } });
    await db.appointment.create({ data: { ...dados, startsAt: h("17:50"), endsAt: h("18:40") } });

    expect(await db.appointment.count()).toBe(2);
  });

  it("ignora consultas canceladas ao checar conflito", async () => {
    const dados = await base();
    await db.appointment.create({
      data: { ...dados, startsAt: h("17:00"), endsAt: h("17:50"), status: "CANCELADA" },
    });
    await db.appointment.create({ data: { ...dados, startsAt: h("17:00"), endsAt: h("17:50") } });

    expect(await db.appointment.count()).toBe(2);
  });

  it("recusa consulta que termina antes de começar", async () => {
    const dados = await base();

    await expect(
      db.appointment.create({ data: { ...dados, startsAt: h("17:00"), endsAt: h("16:00") } }),
    ).rejects.toThrow(/appointment_range_valid|23514/);
  });
});
