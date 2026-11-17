import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { criarAdmin, criarPaciente, criarProfissional, criarSala, resetDb } from "@/test/db";

const h = (hora: string): Date => new Date(`2026-11-20T${hora}:00Z`);

type Base = { patientId: string; professionalId: string; createdById: string };

async function base(): Promise<Base> {
  const [admin, profissional, paciente] = await Promise.all([
    criarAdmin(),
    criarProfissional(),
    criarPaciente(),
  ]);
  return { patientId: paciente.id, professionalId: profissional.id, createdById: admin.id };
}

describe("restrições de conflito no banco", () => {
  beforeEach(resetDb);

  it("bloqueia o mesmo paciente duas vezes no mesmo horário do mesmo profissional", async () => {
    const dados = await base();
    await db.appointment.create({ data: { ...dados, startsAt: h("17:00"), endsAt: h("17:50") } });

    await expect(
      db.appointment.create({ data: { ...dados, startsAt: h("17:30"), endsAt: h("18:20") } }),
    ).rejects.toThrow(/appointment_patient_professional_no_overlap|23P01/);
  });

  it("aceita pacientes diferentes no mesmo horário do mesmo profissional", async () => {
    const dados = await base();
    const outro = await criarPaciente("Antônia Pereira", "+5562900000002");
    await db.appointment.create({ data: { ...dados, startsAt: h("17:00"), endsAt: h("17:50") } });
    await db.appointment.create({
      data: { ...dados, patientId: outro.id, startsAt: h("17:00"), endsAt: h("17:50") },
    });

    expect(await db.appointment.count()).toBe(2);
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

  it("aceita a mesma sala para profissionais diferentes no mesmo horário", async () => {
    const dados = await base();
    const [outro, sala] = await Promise.all([criarProfissional("Bruno"), criarSala()]);
    await db.appointment.create({
      data: { ...dados, roomId: sala.id, startsAt: h("17:00"), endsAt: h("17:50") },
    });
    await db.appointment.create({
      data: { ...dados, professionalId: outro.id, roomId: sala.id, startsAt: h("17:10"), endsAt: h("18:00") },
    });

    expect(await db.appointment.count()).toBe(2);
  });

  it("aceita profissionais diferentes no mesmo horário quando não há sala", async () => {
    const dados = await base();
    const outro = await criarProfissional("Bruno");
    await db.appointment.create({ data: { ...dados, startsAt: h("17:00"), endsAt: h("17:50") } });
    await db.appointment.create({
      data: { ...dados, professionalId: outro.id, startsAt: h("17:00"), endsAt: h("17:50") },
    });

    expect(await db.appointment.count()).toBe(2);
  });

  it("recusa consulta que termina antes de começar", async () => {
    const dados = await base();

    await expect(
      db.appointment.create({ data: { ...dados, startsAt: h("17:00"), endsAt: h("16:00") } }),
    ).rejects.toThrow(/appointment_range_valid|23514/);
  });
});
