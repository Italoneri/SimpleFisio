import { beforeEach, describe, expect, it } from "vitest";
import { criarConsulta, criarSerie, remarcarConsulta, type Ator } from "@/features/agenda/consultas";
import type { Intervalo } from "@/features/agenda/recorrencia";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, criarPaciente, resetDb } from "@/test/db";
import { previaDaSuspensao, reabrirAtendimento, suspenderAtendimento } from "./suspender";

// Quarta-feira, 2 de dezembro de 2026. Horários em UTC (São Paulo = UTC−3).
const h = (hora: string): Date => new Date(`2026-12-02T${hora}:00Z`);
const AGORA = h("13:00"); // 10h em São Paulo
const MANHA_E_TARDE: Intervalo = { startsAt: h("11:00"), endsAt: h("21:00") }; // 8h às 18h

describe("suspender atendimento", () => {
  let admin: Ator;
  let mariaId: string;
  let antoniaId: string;

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    admin = { userId: (await criarAdmin()).id, role: "ADMIN" };
    mariaId = (await criarPaciente("Maria das Dores", "+5562900000001")).id;
    antoniaId = (await criarPaciente("Antônia Pereira", "+5562900000002")).id;
  });

  /** Marca a consulta como se fosse dias antes, para valer qualquer horário do dia 2. */
  async function consulta(patientId: string, startsAt: Date): Promise<string> {
    const resultado = await criarConsulta(admin, { patientId, startsAt }, new Date("2026-11-20T12:00:00Z"));
    if (!resultado.ok) throw new Error("consulta deveria ter sido criada");
    return resultado.value.id;
  }

  async function suspender(intervalo = MANHA_E_TARDE, agora = AGORA): Promise<string> {
    const resultado = await suspenderAtendimento(admin, [intervalo], agora);
    if (!resultado.ok) throw new Error("suspensão deveria ter sido criada");
    return resultado.value.suspensionId;
  }

  const statusDe = async (id: string) => (await db.appointment.findUniqueOrThrow({ where: { id } })).status;
  const avisosDeSuspensao = () => db.reminder.findMany({ where: { kind: "ATENDIMENTO_SUSPENSO" } });

  it("cancela só o que encosta e só o que ainda não começou", async () => {
    const jaComecou = await consulta(mariaId, h("12:30")); // 9h30, antes das 10h de agora
    const dentro = await consulta(mariaId, h("15:00"));
    const encostaNoFim = await consulta(antoniaId, h("20:30")); // 17h30 às 18h20
    const depois = await consulta(mariaId, h("21:00")); // começa quando a suspensão termina

    const suspensionId = await suspender();

    expect(await statusDe(jaComecou)).toBe("AGENDADA");
    expect(await statusDe(dentro)).toBe("CANCELADA");
    expect(await statusDe(encostaNoFim)).toBe("CANCELADA");
    expect(await statusDe(depois)).toBe("AGENDADA");
    const canceladas = await db.appointment.findMany({ where: { suspensionId }, select: { id: true } });
    expect(canceladas.map((c) => c.id).sort()).toEqual([dentro, encostaNoFim].sort());
  });

  it("cria um aviso por paciente, mesmo com duas consultas, e não o aviso comum de cancelamento", async () => {
    const primeira = await consulta(mariaId, h("14:00"));
    const segunda = await consulta(mariaId, h("17:00"));
    await consulta(antoniaId, h("15:00"));

    const suspensionId = await suspender();

    const avisos = await avisosDeSuspensao();
    expect(avisos).toHaveLength(2);
    expect(avisos.find((a) => a.patientId === mariaId)).toMatchObject({
      dedupeKey: `suspensao:${suspensionId}:${mariaId}`,
      suspensionId,
      appointmentId: null,
      status: "PENDENTE",
      scheduledFor: AGORA,
    });
    const daMaria = await db.appointment.findMany({ where: { id: { in: [primeira, segunda] } } });
    expect(daMaria.every((c) => c.suspensionId === suspensionId)).toBe(true);
    expect(await db.reminder.count({ where: { kind: "CANCELADA" } })).toBe(0);
  });

  it("audita o intervalo e as contagens, sem telefone", async () => {
    await consulta(mariaId, h("14:00"));
    await consulta(mariaId, h("17:00"));

    const suspensionId = await suspender();

    const auditoria = await db.auditLog.findFirstOrThrow({ where: { action: "atendimento.suspender" } });
    expect(auditoria).toMatchObject({
      actorUserId: admin.userId,
      entityType: "ServiceSuspension",
      entityId: suspensionId,
      details: {
        startsAt: MANHA_E_TARDE.startsAt.toISOString(),
        endsAt: MANHA_E_TARDE.endsAt.toISOString(),
        canceladas: 2,
        pacientes: 1,
      },
    });
    expect(JSON.stringify(auditoria.details)).not.toContain("900000");
  });

  it("suspende vários dias num lote: uma suspensão por dia e um aviso por paciente", async () => {
    const sexta = { startsAt: new Date("2026-12-04T11:00:00Z"), endsAt: new Date("2026-12-04T21:00:00Z") };
    const naQuarta = await consulta(mariaId, h("14:00"));
    const naSexta = await consulta(mariaId, new Date("2026-12-04T14:00:00Z"));
    await consulta(antoniaId, new Date("2026-12-04T15:00:00Z"));

    const resultado = await suspenderAtendimento(admin, [sexta, MANHA_E_TARDE], AGORA);

    if (!resultado.ok) throw new Error("suspensão deveria ter sido criada");
    const dias = await db.serviceSuspension.findMany({ orderBy: { startsAt: "asc" } });
    expect(dias).toHaveLength(2);
    expect(dias[0]?.loteId).toBe(dias[1]?.loteId);
    expect(resultado.value.suspensionId).toBe(dias[0]?.id);
    expect(await statusDe(naQuarta)).toBe("CANCELADA");
    expect(await statusDe(naSexta)).toBe("CANCELADA");
    const avisos = await avisosDeSuspensao();
    expect(avisos).toHaveLength(2);
    expect(avisos.find((a) => a.patientId === mariaId)?.suspensionId).toBe(dias[0]?.id);
    expect(avisos.find((a) => a.patientId === antoniaId)?.suspensionId).toBe(dias[1]?.id);
  });

  it("não duplica um dia que já está suspenso ao suspender o lote de novo", async () => {
    const sexta = { startsAt: new Date("2026-12-04T11:00:00Z"), endsAt: new Date("2026-12-04T21:00:00Z") };
    await suspender();

    await suspenderAtendimento(admin, [MANHA_E_TARDE, sexta], AGORA);

    expect(await db.serviceSuspension.count()).toBe(2);
  });

  it("recusa a lista vazia", async () => {
    expect(await suspenderAtendimento(admin, [], AGORA)).toEqual({ ok: false, error: "sem_dias" });
  });

  it("duas confirmações simultâneas criam uma suspensão e um aviso por paciente", async () => {
    await consulta(mariaId, h("14:00"));

    const [a, b] = await Promise.all([suspender(), suspender()]);

    expect(a).toBe(b);
    expect(await db.serviceSuspension.count()).toBe(1);
    expect(await avisosDeSuspensao()).toHaveLength(1);
  });

  it("cancela também a consulta marcada depois da prévia", async () => {
    await consulta(mariaId, h("14:00"));
    const previa = await previaDaSuspensao([MANHA_E_TARDE], AGORA);
    const marcadaDepois = await consulta(antoniaId, h("16:00"));

    await suspender();

    expect(previa.consultas).toHaveLength(1);
    expect(await statusDe(marcadaDepois)).toBe("CANCELADA");
    expect(await avisosDeSuspensao()).toHaveLength(2);
  });

  it("uma consulta marcada ao mesmo tempo não nasce dentro do intervalo", async () => {
    const [, criada] = await Promise.all([
      suspender(),
      criarConsulta(admin, { patientId: mariaId, startsAt: h("15:00") }, AGORA),
    ]);

    const ativasNoIntervalo = await db.appointment.count({
      where: {
        status: { in: ["AGENDADA", "CONFIRMADA"] },
        startsAt: { lt: MANHA_E_TARDE.endsAt },
        endsAt: { gt: MANHA_E_TARDE.startsAt },
      },
    });
    expect(ativasNoIntervalo).toBe(0);
    // Ou a consulta foi recusada (a suspensão veio antes), ou foi criada e logo cancelada por ela.
    if (criada.ok) expect(await statusDe(criada.value.id)).toBe("CANCELADA");
    else expect(criada.error).toEqual({ tipo: "suspenso", datas: [h("15:00")] });
  });

  it("a prévia conta pacientes e quem não ativou os lembretes", async () => {
    await consulta(mariaId, h("14:00"));
    await consulta(mariaId, h("17:00"));
    await consulta(antoniaId, h("15:00"));
    await db.pushSubscription.create({
      data: { patientId: mariaId, endpoint: "https://push.exemplo/1", p256dh: "k", auth: "a", viaPhone: "+5562900000001" },
    });

    const previa = await previaDaSuspensao([MANHA_E_TARDE], AGORA);

    expect(previa).toMatchObject({ pacientes: 2, semLembretes: 1 });
    expect(previa.consultas.map((c) => c.patient.name)).toEqual(["Maria das Dores", "Antônia Pereira", "Maria das Dores"]);
  });

  describe("novas marcações", () => {
    it("criarConsulta e remarcarConsulta recusam horário suspenso", async () => {
      const foraDoIntervalo = await consulta(mariaId, h("22:00"));
      await suspender();

      const nova = await criarConsulta(admin, { patientId: antoniaId, startsAt: h("15:00") }, AGORA);
      const remarcada = await remarcarConsulta(admin, foraDoIntervalo, h("16:00"), AGORA);

      expect(nova).toEqual({ ok: false, error: { tipo: "suspenso", datas: [h("15:00")] } });
      expect(remarcada).toEqual({ ok: false, error: { tipo: "suspenso", datas: [h("16:00")] } });
    });

    // Toda quarta às 14h (17h UTC) a partir de 25 de novembro: a segunda data cai no dia 2, suspenso.
    const quartas = (semanas: number, primeiroDia = "2026-11-25") =>
      criarSerie(
        admin,
        { patientId: mariaId, primeiroDia, diasDaSemana: [3], hora: "14:00", semanas },
        new Date("2026-11-20T12:00:00Z"),
      );

    it("criarSerie pula as datas suspensas e o aviso ao paciente diz quais", async () => {
      await suspender();

      const serie = await quartas(3);

      expect(serie).toMatchObject({ ok: true, value: { total: 2 } });
      const datas = await db.appointment.findMany({ orderBy: { startsAt: "asc" }, select: { startsAt: true } });
      expect(datas.map((c) => c.startsAt)).toEqual([new Date("2026-11-25T17:00:00Z"), new Date("2026-12-09T17:00:00Z")]);
      expect(await db.reminder.findFirstOrThrow({ where: { kind: "SERIE_CRIADA" } })).toMatchObject({
        summary: "toda quarta às 14h, de 25 de novembro a 9 de dezembro, menos 2 de dezembro",
      });
      expect(await db.auditLog.findFirstOrThrow({ where: { action: "serie.criar" } })).toMatchObject({
        details: { total: 2, puladas: 1 },
      });
    });

    it("criarSerie recusa quando todas as datas caem na suspensão", async () => {
      await suspender();

      const serie = await quartas(1, "2026-12-02");

      expect(serie).toEqual({ ok: false, error: { tipo: "suspenso", datas: [h("17:00")] } });
      expect(await db.appointment.count()).toBe(0);
    });

    it("reabrir não restaura as canceladas, libera novas marcações e é auditado", async () => {
      const cancelada = await consulta(mariaId, h("14:00"));
      const suspensionId = await suspender();

      const reaberta = await reabrirAtendimento(admin, suspensionId, AGORA);
      const nova = await criarConsulta(admin, { patientId: antoniaId, startsAt: h("15:00") }, AGORA);

      expect(reaberta.ok).toBe(true);
      expect(await statusDe(cancelada)).toBe("CANCELADA");
      expect(nova.ok).toBe(true);
      expect(await db.serviceSuspension.findUniqueOrThrow({ where: { id: suspensionId } })).toMatchObject({
        reopenedAt: AGORA,
        reopenedById: admin.userId,
      });
      expect(await db.auditLog.count({ where: { action: "atendimento.reabrir", entityId: suspensionId } })).toBe(1);
      expect(await db.reminder.count({ where: { kind: { not: "ATENDIMENTO_SUSPENSO" }, patientId: mariaId } })).toBe(1);
    });

    it("suspender de novo o mesmo intervalo depois de reabrir cria outra suspensão", async () => {
      const primeira = await suspender();
      await reabrirAtendimento(admin, primeira, AGORA);

      const segunda = await suspender();

      expect(segunda).not.toBe(primeira);
    });
  });
});
