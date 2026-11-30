import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { somarMinutos } from "@/lib/datas";
import { criarAdmin, criarConfiguracoes, criarPaciente, resetDb } from "@/test/db";
import {
  agendaEntre,
  cancelarConsulta,
  consultasFuturas,
  consultasPorDia,
  criarConsulta,
  criarSerie,
  historico,
  marcarStatus,
  proximaConsulta,
  remarcarConsulta,
  responderPresenca,
  type Ator,
} from "./consultas";

const AGORA = new Date("2026-11-16T12:00:00Z"); // segunda-feira, 9h em São Paulo
const h = (dia: string, hora: string): Date => new Date(`2026-11-${dia}T${hora}:00Z`);

type Cenario = { admin: Ator; pacienteId: string; outroPacienteId: string };

async function cenario(): Promise<Cenario> {
  await criarConfiguracoes();
  const [admin, paciente, outroPaciente] = await Promise.all([
    criarAdmin(),
    criarPaciente("Maria das Dores", "+5562900000001"),
    criarPaciente("Antônia Pereira", "+5562900000002"),
  ]);
  return { admin: { userId: admin.id, role: "ADMIN" }, pacienteId: paciente.id, outroPacienteId: outroPaciente.id };
}

describe("agenda", () => {
  let c: Cenario;

  beforeEach(async () => {
    await resetDb();
    c = await cenario();
  });

  const nova = (startsAt: Date, patientId = c.pacienteId) => criarConsulta(c.admin, { patientId, startsAt }, AGORA);

  async function criada(startsAt: Date): Promise<string> {
    const resultado = await nova(startsAt);
    if (!resultado.ok) throw new Error("consulta deveria ter sido criada");
    return resultado.value.id;
  }

  describe("criarConsulta", () => {
    it("cria a consulta com a duração padrão da clínica, auditoria e aviso ao paciente", async () => {
      const resultado = await nova(h("20", "17:00"));

      expect(resultado).toMatchObject({ ok: true, value: { status: "AGENDADA" } });
      const consulta = await db.appointment.findFirstOrThrow();
      expect(consulta.endsAt).toEqual(h("20", "17:50"));
      expect(await db.auditLog.findFirstOrThrow()).toMatchObject({
        actorUserId: c.admin.userId,
        action: "consulta.criar",
        entityId: consulta.id,
      });
      expect(await db.reminder.findFirstOrThrow()).toMatchObject({
        kind: "CRIADA",
        status: "PENDENTE",
        patientId: c.pacienteId,
        appointmentId: consulta.id,
      });
    });

    it("aceita vários pacientes no mesmo horário, sem limite", async () => {
      const outros = await Promise.all(
        Array.from({ length: 9 }, (_, i) => criarPaciente(`Paciente ${i}`, `+556290000010${i}`)),
      );

      const resultados = [await nova(h("20", "17:00"))];
      for (const outro of outros) resultados.push(await nova(h("20", "17:00"), outro.id));

      expect(resultados.every((r) => r.ok)).toBe(true);
      expect(await db.appointment.count()).toBe(10);
    });

    it("recusa o mesmo paciente em horários que se sobrepõem", async () => {
      await nova(h("20", "17:00"));

      expect(await nova(h("20", "17:30"))).toEqual({
        ok: false,
        error: { tipo: "conflito", conflitos: [{ tipo: "paciente", startsAt: h("20", "17:30") }] },
      });
    });

    it("aceita consultas encostadas: 14h00–14h50 e 14h50–15h40", async () => {
      await nova(h("20", "17:00"));

      expect(await nova(h("20", "17:50"))).toMatchObject({ ok: true });
    });

    it("deixa passar só uma de duas gravações simultâneas do mesmo paciente e horário", async () => {
      const resultados = await Promise.all([nova(h("20", "17:00")), nova(h("20", "17:00"))]);

      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(resultados.find((r) => !r.ok)).toMatchObject({ error: { tipo: "conflito" } });
      expect(await db.appointment.count()).toBe(1);
    });

    it("recusa paciente anonimizado ou inativo", async () => {
      await db.patient.update({ where: { id: c.outroPacienteId }, data: { anonymizedAt: AGORA } });
      await db.patient.update({ where: { id: c.pacienteId }, data: { active: false } });

      expect(await nova(h("20", "17:00"), c.outroPacienteId)).toEqual({
        ok: false,
        error: { tipo: "dados_invalidos" },
      });
      expect(await nova(h("20", "17:00"))).toEqual({ ok: false, error: { tipo: "dados_invalidos" } });
    });

    it("não avisa o paciente quando a consulta registrada já passou", async () => {
      await nova(h("13", "17:00"));

      expect(await db.reminder.count()).toBe(0);
    });
  });

  describe("criarSerie", () => {
    const serie = (extra: { primeiroDia?: string; semanas?: number } = {}) =>
      criarSerie(
        c.admin,
        {
          patientId: c.pacienteId,
          primeiroDia: extra.primeiroDia ?? "2026-11-17",
          diasDaSemana: [2, 4],
          hora: "14:00",
          semanas: extra.semanas ?? 8,
        },
        AGORA,
      );

    it("cria as 16 consultas e manda uma única mensagem-resumo", async () => {
      const resultado = await serie();

      expect(resultado).toMatchObject({ ok: true, value: { total: 16 } });
      expect(await db.appointment.count()).toBe(16);
      const lembretes = await db.reminder.findMany();
      expect(lembretes).toHaveLength(1);
      expect(lembretes[0]).toMatchObject({
        kind: "SERIE_CRIADA",
        summary: "toda terça e quinta às 14h, de 17 de novembro a 7 de janeiro",
      });
    });

    it("não cria nenhuma consulta quando o paciente já tem consulta numa das datas, e lista os conflitos", async () => {
      await nova(h("26", "17:20"));

      const resultado = await serie();

      expect(resultado).toEqual({
        ok: false,
        error: { tipo: "conflito", conflitos: [{ tipo: "paciente", startsAt: h("26", "17:00") }] },
      });
      expect(await db.appointment.count()).toBe(1);
      expect(await db.appointmentSeries.count()).toBe(0);
    });

    it("tira as datas desmarcadas, acrescenta as avulsas e conta tudo no aviso", async () => {
      const resultado = await criarSerie(
        c.admin,
        {
          patientId: c.pacienteId,
          primeiroDia: "2026-11-17",
          diasDaSemana: [2],
          hora: "14:00",
          semanas: 3,
          desmarcadas: ["2026-11-24"],
          extras: ["2026-11-26"],
        },
        AGORA,
      );

      expect(resultado).toMatchObject({ ok: true, value: { total: 3 } });
      const inicios = (await db.appointment.findMany({ orderBy: { startsAt: "asc" } })).map((a) => a.startsAt);
      expect(inicios).toEqual([h("17", "17:00"), h("26", "17:00"), new Date("2026-12-01T17:00:00Z")]);
      expect(await db.reminder.findFirst()).toMatchObject({
        kind: "SERIE_CRIADA",
        summary: "toda terça às 14h, de 17 de novembro a 1 de dezembro, menos 24 de novembro, e também em 26 de novembro",
      });
    });

    it("marca as datas com horário próprio no horário delas e diz isso no aviso", async () => {
      const resultado = await criarSerie(
        c.admin,
        {
          patientId: c.pacienteId,
          primeiroDia: "2026-11-17",
          diasDaSemana: [2],
          hora: "14:00",
          semanas: 3,
          extras: ["2026-11-26"],
          horaDoDia: new Map([
            ["2026-11-24", "09:00"],
            ["2026-11-26", "10:30"],
          ]),
        },
        AGORA,
      );

      expect(resultado).toMatchObject({ ok: true, value: { total: 4 } });
      const inicios = (await db.appointment.findMany({ orderBy: { startsAt: "asc" } })).map((a) => a.startsAt);
      expect(inicios).toEqual([h("17", "17:00"), h("24", "12:00"), h("26", "13:30"), new Date("2026-12-01T17:00:00Z")]);
      expect(await db.reminder.findFirst()).toMatchObject({
        summary:
          "toda terça às 14h, de 17 de novembro a 1 de dezembro, mas em 24 de novembro às 9h, e também em 26 de novembro às 10h30",
      });
    });

    it("cria uma série só de datas avulsas, sem dia da semana", async () => {
      const resultado = await criarSerie(
        c.admin,
        { patientId: c.pacienteId, primeiroDia: "2026-11-17", diasDaSemana: [], hora: "14:00", semanas: 1, extras: ["2026-11-19"] },
        AGORA,
      );

      expect(resultado).toMatchObject({ ok: true, value: { total: 2 } });
      expect(await db.reminder.findFirst()).toMatchObject({ summary: "em 17 de novembro e 19 de novembro, às 14h" });
    });

    it("recusa quando todas as datas foram tiradas", async () => {
      const vazia = await criarSerie(
        c.admin,
        { patientId: c.pacienteId, primeiroDia: "2026-11-17", diasDaSemana: [2], hora: "14:00", semanas: 1, desmarcadas: ["2026-11-17"] },
        AGORA,
      );

      expect(vazia).toEqual({ ok: false, error: { tipo: "sem_datas" } });
      expect(await db.appointmentSeries.count()).toBe(0);
    });
  });

  describe("remarcarConsulta", () => {
    it("muda o horário, volta para AGENDADA, limpa a resposta e avisa o paciente", async () => {
      const id = await criada(h("20", "17:00"));
      await db.appointment.update({
        where: { id },
        data: { status: "CONFIRMADA", patientResponse: "VAI", respondedAt: AGORA },
      });

      const resultado = await remarcarConsulta(c.admin, id, h("21", "13:00"), AGORA);

      expect(resultado).toMatchObject({ ok: true });
      expect(await db.appointment.findUniqueOrThrow({ where: { id } })).toMatchObject({
        startsAt: h("21", "13:00"),
        endsAt: h("21", "13:50"),
        status: "AGENDADA",
        patientResponse: null,
        respondedAt: null,
      });
      expect(await db.reminder.count({ where: { kind: "REMARCADA", appointmentId: id } })).toBe(1);
      expect(await db.auditLog.count({ where: { action: "consulta.remarcar" } })).toBe(1);
    });

    it("recusa remarcar para cima de outra consulta do mesmo paciente", async () => {
      await nova(h("21", "13:00"));
      const id = await criada(h("20", "17:00"));

      expect(await remarcarConsulta(c.admin, id, h("21", "13:20"), AGORA)).toMatchObject({
        ok: false,
        error: { tipo: "conflito", conflitos: [{ tipo: "paciente" }] },
      });
      expect((await db.appointment.findUniqueOrThrow({ where: { id } })).startsAt).toEqual(h("20", "17:00"));
    });

    it("permite mover a consulta para um horário que só conflita com ela mesma", async () => {
      const id = await criada(h("20", "17:00"));

      expect(await remarcarConsulta(c.admin, id, h("20", "17:20"), AGORA)).toMatchObject({ ok: true });
    });

    it("recusa remarcar consulta cancelada", async () => {
      const id = await criada(h("20", "17:00"));
      await cancelarConsulta(c.admin, id, "esta", AGORA);

      expect(await remarcarConsulta(c.admin, id, h("21", "13:00"), AGORA)).toEqual({
        ok: false,
        error: { tipo: "transicao_invalida" },
      });
    });
  });

  describe("cancelarConsulta", () => {
    it("cancela uma consulta e avisa o paciente", async () => {
      const id = await criada(h("20", "17:00"));

      expect(await cancelarConsulta(c.admin, id, "esta", AGORA)).toEqual({ ok: true, value: { canceladas: 1 } });
      expect((await db.appointment.findUniqueOrThrow({ where: { id } })).status).toBe("CANCELADA");
      expect(await db.reminder.count({ where: { kind: "CANCELADA", appointmentId: id } })).toBe(1);
    });

    it("cancela esta e as próximas da série com uma mensagem só, sem tocar nas anteriores", async () => {
      await criarSerie(
        c.admin,
        { patientId: c.pacienteId, primeiroDia: "2026-11-17", diasDaSemana: [2, 4], hora: "14:00", semanas: 2 },
        AGORA,
      );
      const consultas = await db.appointment.findMany({ orderBy: { startsAt: "asc" } });

      const resultado = await cancelarConsulta(c.admin, consultas[1].id, "esta_e_proximas", AGORA);

      expect(resultado).toEqual({ ok: true, value: { canceladas: 3 } });
      const status = (await db.appointment.findMany({ orderBy: { startsAt: "asc" } })).map((a) => a.status);
      expect(status).toEqual(["AGENDADA", "CANCELADA", "CANCELADA", "CANCELADA"]);
      expect(await db.reminder.count({ where: { kind: "SERIE_CANCELADA" } })).toBe(1);
      expect(await db.reminder.count({ where: { kind: "CANCELADA" } })).toBe(0);
    });
  });

  describe("marcarStatus", () => {
    it("deixa a recepção marcar a consulta como realizada depois do início", async () => {
      const id = await criada(h("20", "17:00"));

      const resultado = await marcarStatus(c.admin, id, "REALIZADA", h("20", "18:00"));

      expect(resultado).toMatchObject({ ok: true });
      expect((await db.appointment.findUniqueOrThrow({ where: { id } })).status).toBe("REALIZADA");
      expect(await db.auditLog.count({ where: { action: "consulta.status" } })).toBe(1);
    });

    it("não deixa marcar como realizada antes do horário", async () => {
      const id = await criada(h("20", "17:00"));

      expect(await marcarStatus(c.admin, id, "REALIZADA", AGORA)).toEqual({
        ok: false,
        error: { tipo: "transicao_invalida" },
      });
    });

    it("corrige uma falta marcada por engano", async () => {
      const id = await criada(h("20", "17:00"));
      await marcarStatus(c.admin, id, "FALTOU", h("20", "18:00"));

      expect(await marcarStatus(c.admin, id, "REALIZADA", h("20", "18:05"))).toMatchObject({ ok: true });
    });
  });

  describe("responderPresenca", () => {
    it("confirma com “Vou comparecer” e volta para AGENDADA com “Não vou poder ir”", async () => {
      const id = await criada(h("20", "17:00"));

      expect(await responderPresenca(c.pacienteId, id, "VAI", AGORA)).toEqual({ ok: true, value: undefined });
      expect(await db.appointment.findUniqueOrThrow({ where: { id } })).toMatchObject({
        status: "CONFIRMADA",
        patientResponse: "VAI",
      });

      await responderPresenca(c.pacienteId, id, "NAO_VAI", AGORA);
      expect(await db.appointment.findUniqueOrThrow({ where: { id } })).toMatchObject({
        status: "AGENDADA",
        patientResponse: "NAO_VAI",
      });
    });

    it("recusa responder sobre uma consulta que não é a próxima", async () => {
      await criada(h("20", "17:00"));
      const depois = await criada(h("24", "17:00"));

      expect(await responderPresenca(c.pacienteId, depois, "VAI", AGORA)).toEqual({
        ok: false,
        error: "nao_e_a_proxima",
      });
    });

    it("recusa responder pela consulta de outro paciente", async () => {
      const id = await criada(h("20", "17:00"));

      expect(await responderPresenca(c.outroPacienteId, id, "VAI", AGORA)).toEqual({
        ok: false,
        error: "nao_e_a_proxima",
      });
      expect((await db.appointment.findUniqueOrThrow({ where: { id } })).patientResponse).toBeNull();
    });

    it("recusa responder depois que a consulta começou", async () => {
      const id = await criada(h("20", "17:00"));

      expect(await responderPresenca(c.pacienteId, id, "VAI", h("20", "17:10"))).toEqual({
        ok: false,
        error: "ja_comecou",
      });
    });
  });

  describe("consultas do paciente", () => {
    it("mostra a próxima consulta ativa", async () => {
      const cancelada = await criada(h("18", "17:00"));
      await cancelarConsulta(c.admin, cancelada, "esta", AGORA);
      const id = await criada(h("20", "17:00"));
      await criada(h("24", "17:00"));

      expect(await proximaConsulta(c.pacienteId, AGORA)).toMatchObject({ id });
      expect(await consultasFuturas(c.pacienteId, AGORA)).toHaveLength(2);
    });

    it("devolve nulo quando não há consulta marcada", async () => {
      expect(await proximaConsulta(c.pacienteId, AGORA)).toBeNull();
    });

    it("lista no histórico só as consultas passadas ou canceladas do próprio paciente", async () => {
      const passada = await criada(h("10", "17:00"));
      const cancelada = await criada(h("20", "17:00"));
      await cancelarConsulta(c.admin, cancelada, "esta", AGORA);
      await criada(h("24", "17:00"));
      await nova(h("11", "17:00"), c.outroPacienteId);

      const lista = await historico(c.pacienteId, AGORA);

      expect(lista.map((a) => a.id)).toEqual([cancelada, passada]);
      expect(await historico(c.outroPacienteId, AGORA)).toHaveLength(1);
    });
  });

  describe("agendaEntre", () => {
    it("lista as consultas do período", async () => {
      await criada(h("20", "17:00"));
      await nova(h("20", "17:00"), c.outroPacienteId);
      await criada(somarMinutos(h("20", "17:00"), 7 * 24 * 60));

      expect(await agendaEntre({ inicio: h("20", "03:00"), fim: h("21", "03:00") })).toHaveLength(2);
    });
  });

  describe("consultasPorDia", () => {
    it("conta por dia de São Paulo e ignora as canceladas", async () => {
      await criada(h("20", "13:00"));
      await nova(h("20", "13:00"), c.outroPacienteId);
      const cancelada = await criada(h("21", "13:00"));
      await cancelarConsulta(c.admin, cancelada, "esta", AGORA);
      await criada(h("22", "13:00"));

      const contagem = await consultasPorDia({ inicio: h("20", "03:00"), fim: h("22", "03:00") });

      expect(contagem.get("2026-11-20")).toBe(2);
      expect(contagem.has("2026-11-21")).toBe(false);
      expect(contagem.has("2026-11-22")).toBe(false);
    });
  });
});
