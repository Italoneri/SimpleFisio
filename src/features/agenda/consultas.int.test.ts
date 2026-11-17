import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { somarMinutos } from "@/lib/datas";
import {
  criarAdmin,
  criarConfiguracoes,
  criarPaciente,
  criarProfissional,
  criarSala,
  resetDb,
} from "@/test/db";
import {
  agendaEntre,
  cancelarConsulta,
  consultasFuturas,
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

type Cenario = {
  admin: Ator;
  profissional: Ator;
  outroProfissional: Ator;
  pacienteId: string;
  outroPacienteId: string;
  salaId: string;
};

async function cenario(): Promise<Cenario> {
  await criarConfiguracoes();
  const [admin, prof, outro, paciente, outroPaciente, sala] = await Promise.all([
    criarAdmin(),
    criarProfissional("Ana"),
    criarProfissional("Bruno"),
    criarPaciente("Maria das Dores", "+5562900000001"),
    criarPaciente("Antônia Pereira", "+5562900000002"),
    criarSala(),
  ]);
  return {
    admin: { userId: admin.id, role: "ADMIN" },
    profissional: { userId: prof.id, role: "PROFISSIONAL" },
    outroProfissional: { userId: outro.id, role: "PROFISSIONAL" },
    pacienteId: paciente.id,
    outroPacienteId: outroPaciente.id,
    salaId: sala.id,
  };
}

describe("agenda", () => {
  let c: Cenario;

  beforeEach(async () => {
    await resetDb();
    c = await cenario();
  });

  const nova = (startsAt: Date, extra: { patientId?: string; professionalId?: string; roomId?: string } = {}) =>
    criarConsulta(
      c.admin,
      {
        patientId: extra.patientId ?? c.pacienteId,
        professionalId: extra.professionalId ?? c.profissional.userId,
        roomId: extra.roomId,
        startsAt,
      },
      AGORA,
    );

  const limitarPorHorario = (maxPatientsPerSlot: number) =>
    db.clinicSettings.update({ where: { id: "clinica" }, data: { maxPatientsPerSlot } });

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

    it("aceita vários pacientes no mesmo horário do profissional, na mesma sala", async () => {
      await nova(h("20", "17:00"), { roomId: c.salaId });

      const resultado = await nova(h("20", "17:00"), { patientId: c.outroPacienteId, roomId: c.salaId });

      expect(resultado).toMatchObject({ ok: true });
      expect(await db.appointment.count()).toBe(2);
    });

    it("recusa quando o horário do profissional já está cheio, sem criar nada", async () => {
      await limitarPorHorario(1);
      await nova(h("20", "17:00"));

      const resultado = await nova(h("20", "17:30"), { patientId: c.outroPacienteId });

      expect(resultado).toEqual({
        ok: false,
        error: { tipo: "conflito", conflitos: [{ tipo: "lotado", startsAt: h("20", "17:30") }] },
      });
      expect(await db.appointment.count()).toBe(1);
    });

    it("conta a lotação pelo instante mais cheio, não pelo total de consultas que encostam", async () => {
      await limitarPorHorario(2);
      const terceiro = await criarPaciente("José Silva", "+5562900000003");
      // Duas consultas que não se sobrepõem entre si: 14h00–14h50 e 14h50–15h40.
      await nova(h("20", "17:00"));
      await nova(h("20", "17:50"), { patientId: c.outroPacienteId });

      // 14h20–15h10 cruza as duas, mas nunca há mais de 2 pessoas ao mesmo tempo.
      expect(await nova(h("20", "17:20"), { patientId: terceiro.id })).toMatchObject({ ok: true });
    });

    it("recusa o mesmo paciente duas vezes no mesmo horário do profissional", async () => {
      await nova(h("20", "17:00"));

      expect(await nova(h("20", "17:30"))).toEqual({
        ok: false,
        error: { tipo: "conflito", conflitos: [{ tipo: "paciente", startsAt: h("20", "17:30") }] },
      });
    });

    it("não conta a lotação de outro profissional", async () => {
      await limitarPorHorario(1);
      await nova(h("20", "17:00"));

      const resultado = await nova(h("20", "17:00"), {
        patientId: c.outroPacienteId,
        professionalId: c.outroProfissional.userId,
      });

      expect(resultado).toMatchObject({ ok: true });
    });

    it("aceita consultas encostadas: 14h00–14h50 e 14h50–15h40", async () => {
      await nova(h("20", "17:00"));

      expect(await nova(h("20", "17:50"), { patientId: c.outroPacienteId })).toMatchObject({ ok: true });
    });

    it("deixa passar só uma de duas criações simultâneas quando resta uma vaga", async () => {
      await limitarPorHorario(1);
      const resultados = await Promise.all([
        nova(h("20", "17:00")),
        nova(h("20", "17:00"), { patientId: c.outroPacienteId }),
      ]);

      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(resultados.find((r) => !r.ok)).toMatchObject({ error: { tipo: "conflito" } });
      expect(await db.appointment.count()).toBe(1);
    });

    it("recusa quando quem pede não é admin", async () => {
      const resultado = await criarConsulta(
        c.profissional,
        { patientId: c.pacienteId, professionalId: c.profissional.userId, startsAt: h("20", "17:00") },
        AGORA,
      );

      expect(resultado).toEqual({ ok: false, error: { tipo: "proibido" } });
    });

    it("recusa paciente anonimizado e profissional inativo", async () => {
      await db.patient.update({ where: { id: c.outroPacienteId }, data: { anonymizedAt: AGORA } });
      await db.user.update({ where: { id: c.outroProfissional.userId }, data: { active: false } });

      expect(await nova(h("20", "17:00"), { patientId: c.outroPacienteId })).toEqual({
        ok: false,
        error: { tipo: "dados_invalidos" },
      });
      expect(await nova(h("20", "17:00"), { professionalId: c.outroProfissional.userId })).toEqual({
        ok: false,
        error: { tipo: "dados_invalidos" },
      });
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
          professionalId: c.profissional.userId,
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

    it("não cria nenhuma consulta quando uma data está cheia, e lista os conflitos", async () => {
      await limitarPorHorario(1);
      await nova(h("26", "17:20"), { patientId: c.outroPacienteId });

      const resultado = await serie();

      expect(resultado).toEqual({
        ok: false,
        error: { tipo: "conflito", conflitos: [{ tipo: "lotado", startsAt: h("26", "17:00") }] },
      });
      expect(await db.appointment.count()).toBe(1);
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

    it("recusa remarcar para um horário cheio", async () => {
      await limitarPorHorario(1);
      await nova(h("21", "13:00"), { patientId: c.outroPacienteId });
      const id = await criada(h("20", "17:00"));

      expect(await remarcarConsulta(c.admin, id, h("21", "13:20"), AGORA)).toMatchObject({
        ok: false,
        error: { tipo: "conflito", conflitos: [{ tipo: "lotado" }] },
      });
      expect((await db.appointment.findUniqueOrThrow({ where: { id } })).startsAt).toEqual(h("20", "17:00"));
    });

    it("permite mover a consulta para um horário que só conflita com ela mesma", async () => {
      await limitarPorHorario(1);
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
        {
          patientId: c.pacienteId,
          professionalId: c.profissional.userId,
          primeiroDia: "2026-11-17",
          diasDaSemana: [2, 4],
          hora: "14:00",
          semanas: 2,
        },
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

    it("não deixa o profissional cancelar", async () => {
      const id = await criada(h("20", "17:00"));

      expect(await cancelarConsulta(c.profissional, id, "esta", AGORA)).toEqual({
        ok: false,
        error: { tipo: "proibido" },
      });
    });
  });

  describe("marcarStatus", () => {
    it("deixa o profissional marcar a própria consulta como realizada depois do início", async () => {
      const id = await criada(h("20", "17:00"));

      const resultado = await marcarStatus(c.profissional, id, "REALIZADA", h("20", "18:00"));

      expect(resultado).toMatchObject({ ok: true });
      expect((await db.appointment.findUniqueOrThrow({ where: { id } })).status).toBe("REALIZADA");
      expect(await db.auditLog.count({ where: { action: "consulta.status" } })).toBe(1);
    });

    it("não deixa marcar como realizada antes do horário", async () => {
      const id = await criada(h("20", "17:00"));

      expect(await marcarStatus(c.profissional, id, "REALIZADA", AGORA)).toEqual({
        ok: false,
        error: { tipo: "transicao_invalida" },
      });
    });

    it("não deixa um profissional mexer na consulta de outro", async () => {
      const id = await criada(h("20", "17:00"));

      expect(await marcarStatus(c.outroProfissional, id, "FALTOU", h("20", "18:00"))).toEqual({
        ok: false,
        error: { tipo: "nao_encontrada" },
      });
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
    it("mostra a próxima consulta ativa com o nome de exibição do profissional", async () => {
      const cancelada = await criada(h("18", "17:00"));
      await cancelarConsulta(c.admin, cancelada, "esta", AGORA);
      const id = await criada(h("20", "17:00"));
      await criada(h("24", "17:00"));

      expect(await proximaConsulta(c.pacienteId, AGORA)).toMatchObject({
        id,
        professional: { displayName: "a fisioterapeuta Ana" },
      });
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
      await nova(h("11", "17:00"), { patientId: c.outroPacienteId });

      const lista = await historico(c.pacienteId, AGORA);

      expect(lista.map((a) => a.id)).toEqual([cancelada, passada]);
      expect(await historico(c.outroPacienteId, AGORA)).toHaveLength(1);
    });
  });

  describe("agendaEntre", () => {
    it("lista as consultas do período, filtrando por profissional", async () => {
      await criada(h("20", "17:00"));
      await nova(h("20", "17:00"), {
        patientId: c.outroPacienteId,
        professionalId: c.outroProfissional.userId,
      });
      await criada(somarMinutos(h("20", "17:00"), 7 * 24 * 60));

      const periodo = { inicio: h("20", "03:00"), fim: h("21", "03:00") };

      expect(await agendaEntre(periodo)).toHaveLength(2);
      expect(await agendaEntre({ ...periodo, professionalId: c.profissional.userId })).toHaveLength(1);
    });
  });
});
