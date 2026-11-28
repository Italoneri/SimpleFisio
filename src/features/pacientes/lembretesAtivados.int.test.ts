import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { criarPaciente, resetDb } from "@/test/db";
import { lembretesAtivadosEm, listarPacientes } from "./cadastro";

const TELEFONE = "+5562900000001";
const DA_FILHA = "+5562900000077";
const NOVEMBRO = (dia: number) => new Date(`2026-11-${String(dia).padStart(2, "0")}T15:00:00Z`);

describe("quem ativou os lembretes no celular", () => {
  let maria: string;
  let jose: string;
  let antonia: string;

  beforeEach(async () => {
    await resetDb();
    maria = (await criarPaciente("Maria das Dores", TELEFONE)).id;
    jose = (await criarPaciente("José Silva", "+5562900000002")).id;
    antonia = (await criarPaciente("Antônia Pereira", "+5562900000003")).id;
  });

  const inscrever = (patientId: string, viaPhone: string, aparelho: string, createdAt: Date) =>
    db.pushSubscription.create({
      data: { patientId, endpoint: `https://fcm.googleapis.com/x/${aparelho}`, p256dh: "p", auth: "a", viaPhone, createdAt },
    });

  it("marca como ativado pela inscrição mais recente, inclusive a que veio do responsável", async () => {
    await inscrever(maria, TELEFONE, "maria", NOVEMBRO(10));
    await inscrever(maria, TELEFONE, "maria-tablet", NOVEMBRO(12));
    await inscrever(jose, DA_FILHA, "filha", NOVEMBRO(11));

    const { itens } = await listarPacientes({ pagina: 1 });
    const ativadoEm = Object.fromEntries(itens.map((p) => [p.id, p.lembretesAtivadosEm]));

    expect(ativadoEm).toEqual({ [maria]: NOVEMBRO(12), [jose]: NOVEMBRO(11), [antonia]: null });
    expect(await lembretesAtivadosEm(maria)).toEqual(NOVEMBRO(12));
    expect(await lembretesAtivadosEm(antonia)).toBeNull();
  });

  it("filtra só quem não ativou", async () => {
    await inscrever(maria, TELEFONE, "maria", NOVEMBRO(10));

    const { itens, total } = await listarPacientes({ pagina: 1, soSemLembretes: true });

    expect(itens.map((p) => p.id).sort()).toEqual([jose, antonia].sort());
    expect(total).toBe(2);
  });
});
