import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { criarPaciente, resetDb } from "@/test/db";
import { listarPacientes } from "./cadastro";

describe("busca de pacientes sem acento", () => {
  let joaoId: string;
  let mariaId: string;

  beforeEach(async () => {
    await resetDb();
    joaoId = (await criarPaciente("João Conceição", null)).id;
    mariaId = (await criarPaciente("Maria da Silva", null)).id;
    await criarPaciente("Ana 100% Feliz", null);
    await criarPaciente("Ana Feliz", null);
    for (let n = 1; n <= 25; n += 1) {
      await criarPaciente(`Paciente Silva ${String(n).padStart(2, "0")}`, null);
    }
  });

  it.each([
    ["joao", ["João Conceição"]],
    ["CONCEICAO", ["João Conceição"]],
    ["joão", ["João Conceição"]],
    ["100%", ["Ana 100% Feliz"]],
    ["a%a", []],
    ["a_a", []],
    ["\\", []],
    ["  maria   da  ", ["Maria da Silva"]],
  ])("acha %j ignorando acento e maiúscula, sem curinga", async (busca, nomes) => {
    const { itens } = await listarPacientes({ pagina: 1, busca });
    expect(itens.map((p) => p.name)).toEqual(nomes);
  });

  it("pagina a busca e conta o total", async () => {
    const primeira = await listarPacientes({ pagina: 1, busca: "silva" });
    const segunda = await listarPacientes({ pagina: 2, busca: "silva" });
    expect([primeira.total, primeira.paginas, primeira.itens.length, segunda.itens.length]).toEqual([26, 2, 20, 6]);
  });

  it("não acha paciente anonimizado", async () => {
    await db.patient.update({ where: { id: joaoId }, data: { anonymizedAt: new Date() } });
    const { itens } = await listarPacientes({ pagina: 1, busca: "joao" });
    expect(itens).toEqual([]);
  });

  it("combina a busca com só sem lembretes", async () => {
    await db.pushSubscription.create({
      data: { patientId: mariaId, endpoint: "https://push.teste/1", p256dh: "k", auth: "a", viaPhone: "+5562900000001" },
    });
    const { itens, total } = await listarPacientes({ pagina: 1, busca: "silva", soSemLembretes: true });
    expect(itens.map((p) => p.name)).not.toContain("Maria da Silva");
    expect(total).toBe(25);
  });
});
