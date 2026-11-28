import { beforeEach, describe, expect, it } from "vitest";
import { cancelarConsulta, criarConsulta, remarcarConsulta, responderPresenca, type Ator } from "@/features/agenda/consultas";
import { somarMinutos } from "@/lib/datas";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, criarPaciente, resetDb } from "@/test/db";
import type { NotificationChannel, Recipient, ReminderMessage, SendResult } from "./canais/tipos";
import { executarJob, processarPendentes } from "./job";

const HORA = 60;
const INICIO = new Date("2026-11-20T17:00:00Z");
/** Momento em que a consulta foi marcada: dois dias antes. */
const MARCADA_EM = somarMinutos(INICIO, -48 * HORA);

class CanalFalso implements NotificationChannel {
  readonly name = "console";
  readonly enviados: { mensagem: ReminderMessage; para: Recipient }[] = [];

  constructor(private readonly respostas: SendResult[] = []) {}

  async send(mensagem: ReminderMessage, para: Recipient): Promise<SendResult> {
    const resposta = this.respostas.shift() ?? { status: "sent" };
    if (resposta.status === "sent") this.enviados.push({ mensagem, para });
    return resposta;
  }
}

describe("job de lembretes", () => {
  let admin: Ator;
  let patientId: string;
  let canal: CanalFalso;

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    admin = { userId: (await criarAdmin()).id, role: "ADMIN" };
    patientId = (await criarPaciente("Maria das Dores", "+5562900000001")).id;
    canal = new CanalFalso();
  });

  async function consultaMarcada(startsAt = INICIO, marcadaEm = MARCADA_EM): Promise<string> {
    const resultado = await criarConsulta(admin, { patientId, startsAt }, marcadaEm);
    if (!resultado.ok) throw new Error("consulta deveria ter sido criada");
    return resultado.value.id;
  }

  /** Marca a consulta e já entrega o aviso de "consulta criada", para os testes olharem só os lembretes. */
  async function consultaJaAvisada(): Promise<string> {
    const id = await consultaMarcada();
    await processarPendentes(MARCADA_EM, new CanalFalso());
    return id;
  }

  const lembretes = () => db.reminder.findMany({ where: { kind: "LEMBRETE" }, orderBy: { scheduledFor: "asc" } });

  describe("avisos de evento", () => {
    it("envia o aviso de consulta criada com o texto contra golpes", async () => {
      await consultaMarcada();

      const resumo = await executarJob(MARCADA_EM, canal);

      expect(resumo.enviados).toBe(1);
      expect(canal.enviados[0].para).toEqual({ patientId, phone: "+5562900000001" });
      expect(canal.enviados[0].mensagem.body).toContain("Olá, Maria.");
      expect(canal.enviados[0].mensagem.body).toContain("A clínica nunca pede dinheiro, Pix ou senhas.");
      expect(await db.reminder.findFirstOrThrow()).toMatchObject({
        status: "ENVIADO",
        channel: "console",
        sentAt: MARCADA_EM,
      });
    });

    it("não envia o aviso de criada se a consulta já foi cancelada, mas envia o de cancelamento", async () => {
      const id = await consultaMarcada();
      await cancelarConsulta(admin, id, "esta", MARCADA_EM);

      await executarJob(MARCADA_EM, canal);

      const porTipo = Object.fromEntries((await db.reminder.findMany()).map((r) => [r.kind, r.status]));
      expect(porTipo).toEqual({ CRIADA: "IGNORADO", CANCELADA: "ENVIADO" });
      expect(canal.enviados).toHaveLength(1);
    });
  });

  describe("lembretes por antecedência", () => {
    it("envia um lembrete 24 h antes e outro 2 h antes", async () => {
      await consultaJaAvisada();

      await executarJob(somarMinutos(INICIO, -24 * HORA), canal);
      await executarJob(somarMinutos(INICIO, -2 * HORA), canal);

      expect(canal.enviados).toHaveLength(2);
      expect((await lembretes()).map((l) => l.status)).toEqual(["ENVIADO", "ENVIADO"]);
    });

    it("não envia antes da hora", async () => {
      await consultaJaAvisada();

      await executarJob(somarMinutos(INICIO, -25 * HORA), canal);

      expect(canal.enviados).toHaveLength(0);
    });

    it("rodar duas vezes seguidas envia uma vez só", async () => {
      await consultaJaAvisada();
      const hora = somarMinutos(INICIO, -24 * HORA);

      await executarJob(hora, canal);
      await executarJob(somarMinutos(hora, 10), canal);

      expect(canal.enviados).toHaveLength(1);
    });

    it("duas execuções simultâneas enviam uma vez só", async () => {
      await consultaJaAvisada();
      const hora = somarMinutos(INICIO, -24 * HORA);

      await Promise.all([executarJob(hora, canal), executarJob(hora, canal), executarJob(hora, canal)]);

      expect(canal.enviados).toHaveLength(1);
      expect(await db.reminder.count({ where: { kind: "LEMBRETE" } })).toBe(1);
    });

    it("remarcar gera lembretes do novo horário e o do horário antigo não sai", async () => {
      const id = await consultaJaAvisada();
      const novoInicio = somarMinutos(INICIO, 72 * HORA);
      await executarJob(somarMinutos(INICIO, -24 * HORA - 1), canal);
      await remarcarConsulta(admin, id, novoInicio, somarMinutos(INICIO, -30 * HORA));
      await processarPendentes(somarMinutos(INICIO, -30 * HORA), new CanalFalso());

      await executarJob(somarMinutos(INICIO, -24 * HORA), canal);
      expect(canal.enviados).toHaveLength(0);

      await executarJob(somarMinutos(novoInicio, -24 * HORA), canal);
      expect(canal.enviados).toHaveLength(1);
      expect(canal.enviados[0].mensagem.body).toContain("23 de novembro");
    });

    it("ignora o “lembrete de 24 h” de uma consulta marcada 3 h antes", async () => {
      await consultaMarcada(INICIO, somarMinutos(INICIO, -3 * HORA));

      await executarJob(somarMinutos(INICIO, -3 * HORA), canal);

      expect(canal.enviados).toHaveLength(1);
      expect(canal.enviados[0].mensagem.body).toContain("marcou uma consulta");
      expect((await lembretes()).map((l) => l.status)).toEqual(["IGNORADO"]);
    });

    it("ignora lembrete atrasado em mais de 60 minutos", async () => {
      await consultaJaAvisada();

      await executarJob(somarMinutos(INICIO, -24 * HORA + 61), canal);

      expect(canal.enviados).toHaveLength(0);
      expect((await lembretes()).map((l) => l.status)).toEqual(["IGNORADO"]);
    });

    it("não lembra quem avisou que não vai, e volta a lembrar se a pessoa mudar de ideia", async () => {
      const id = await consultaJaAvisada();
      await responderPresenca(patientId, id, "NAO_VAI", somarMinutos(INICIO, -30 * HORA));

      await executarJob(somarMinutos(INICIO, -24 * HORA), canal);
      expect(canal.enviados).toHaveLength(0);

      await responderPresenca(patientId, id, "VAI", somarMinutos(INICIO, -10 * HORA));
      await executarJob(somarMinutos(INICIO, -2 * HORA), canal);
      expect(canal.enviados).toHaveLength(1);
    });

    it("não lembra consulta cancelada", async () => {
      const id = await consultaJaAvisada();
      await cancelarConsulta(admin, id, "esta", somarMinutos(INICIO, -30 * HORA));
      await processarPendentes(somarMinutos(INICIO, -30 * HORA), new CanalFalso());

      await executarJob(somarMinutos(INICIO, -24 * HORA), canal);

      expect(canal.enviados).toHaveLength(0);
    });

    it("usa as antecedências configuradas pelo admin", async () => {
      await db.clinicSettings.update({ where: { id: "clinica" }, data: { reminderOffsetsMinutes: [6 * HORA] } });
      await consultaJaAvisada();

      await executarJob(somarMinutos(INICIO, -24 * HORA), canal);
      expect(canal.enviados).toHaveLength(0);

      await executarJob(somarMinutos(INICIO, -6 * HORA), canal);
      expect(canal.enviados).toHaveLength(1);
    });
  });

  describe("paciente sem destino ou removido", () => {
    it("envia, em terceira pessoa, o aviso do paciente sem celular próprio que tem responsável", async () => {
      await db.patient.update({ where: { id: patientId }, data: { phone: null } });
      await db.patientGuardian.create({ data: { patientId, name: "Ana Filha", phone: "+5562900000088" } });
      await consultaMarcada();

      const resumo = await executarJob(MARCADA_EM, canal);

      expect(resumo).toMatchObject({ enviados: 1, ignorados: 0 });
      expect(canal.enviados[0].para).toEqual({ patientId, phone: null });
      expect(canal.enviados[0].mensagem.body).toMatch(/^A Clínica Teste marcou uma consulta para Maria: /);
    });

    it("marca SEM_DESTINO quando o canal não tem para onde enviar", async () => {
      await consultaMarcada();

      const resumo = await executarJob(MARCADA_EM, new CanalFalso([{ status: "no_destination" }]));

      expect(resumo.semDestino).toBe(1);
      expect((await db.reminder.findFirstOrThrow()).status).toBe("SEM_DESTINO");
    });

    it("ignora, sem erro, o lembrete pendente de paciente anonimizado", async () => {
      await consultaMarcada();
      await db.patient.update({
        where: { id: patientId },
        data: { name: null, phone: null, anonymizedAt: MARCADA_EM },
      });

      const resumo = await executarJob(MARCADA_EM, canal);

      expect(resumo.ignorados).toBe(1);
      expect(canal.enviados).toHaveLength(0);
      expect((await db.reminder.findFirstOrThrow()).status).toBe("IGNORADO");
    });
  });

  describe("falhas de envio", () => {
    const falha = (retryable: boolean): SendResult => ({ status: "failed", error: "fora do ar", retryable });

    it("tenta de novo até 3 vezes e depois marca FALHOU com o erro", async () => {
      await consultaMarcada();
      const instavel = new CanalFalso([falha(true), falha(true), falha(true)]);

      await executarJob(MARCADA_EM, instavel);
      expect((await db.reminder.findFirstOrThrow()).status).toBe("PENDENTE");
      await executarJob(somarMinutos(MARCADA_EM, 10), instavel);
      await executarJob(somarMinutos(MARCADA_EM, 20), instavel);

      expect(await db.reminder.findFirstOrThrow()).toMatchObject({
        status: "FALHOU",
        attempts: 3,
        error: "fora do ar",
      });
    });

    it("envia na segunda tentativa quando a primeira falha", async () => {
      await consultaMarcada();
      const instavel = new CanalFalso([falha(true)]);

      await executarJob(MARCADA_EM, instavel);
      await executarJob(somarMinutos(MARCADA_EM, 10), instavel);

      expect(instavel.enviados).toHaveLength(1);
      expect((await db.reminder.findFirstOrThrow()).status).toBe("ENVIADO");
    });

    it("não tenta de novo quando a falha é definitiva", async () => {
      await consultaMarcada();

      await executarJob(MARCADA_EM, new CanalFalso([falha(false)]));

      expect(await db.reminder.findFirstOrThrow()).toMatchObject({ status: "FALHOU", attempts: 1 });
    });

    it("trata como falha, sem derrubar o job, o canal que lança erro", async () => {
      await consultaMarcada();
      const quebrado: NotificationChannel = {
        name: "console",
        send: () => Promise.reject(new Error("explodiu")),
      };

      const resumo = await executarJob(MARCADA_EM, quebrado);

      expect(resumo.falhas).toBe(1);
      expect(await db.reminder.findFirstOrThrow()).toMatchObject({ status: "PENDENTE", error: "explodiu" });
    });

    it("marca FALHOU, sem reenviar, o envio parado há mais de 15 minutos", async () => {
      await consultaMarcada();
      await db.reminder.updateMany({ data: { status: "ENVIANDO", claimedAt: MARCADA_EM, attempts: 1 } });

      await executarJob(somarMinutos(MARCADA_EM, 16), canal);

      expect(canal.enviados).toHaveLength(0);
      expect((await db.reminder.findFirstOrThrow()).status).toBe("FALHOU");
    });
  });

  describe("limpeza", () => {
    it("apaga códigos, contagens de limite e sessões vencidos há mais de um dia", async () => {
      const antigo = somarMinutos(MARCADA_EM, -25 * HORA);
      await db.otpChallenge.create({
        data: { phone: "+5562900000001", codeHash: "x", expiresAt: antigo, createdAt: antigo },
      });
      await db.rateLimitEvent.create({ data: { keyHash: "x", createdAt: antigo } });
      await db.session.create({ data: { tokenHash: "velha", kind: "PATIENT", patientId, expiresAt: antigo } });
      await db.session.create({
        data: { tokenHash: "viva", kind: "PATIENT", patientId, expiresAt: somarMinutos(MARCADA_EM, HORA) },
      });

      await executarJob(MARCADA_EM, canal);

      expect(await db.otpChallenge.count()).toBe(0);
      expect(await db.rateLimitEvent.count()).toBe(0);
      expect((await db.session.findMany()).map((s) => s.tokenHash)).toEqual(["viva"]);
    });
  });
});
