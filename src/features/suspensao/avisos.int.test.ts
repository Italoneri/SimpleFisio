import { beforeEach, describe, expect, it } from "vitest";
import { criarConsulta, type Ator } from "@/features/agenda/consultas";
import type { Intervalo } from "@/features/agenda/recorrencia";
import { ConsoleChannel } from "@/features/lembretes/canais/console";
import { WebPushChannel } from "@/features/lembretes/canais/webpush";
import { processarPendentes } from "@/features/lembretes/job";
import type { NotificationChannel, ReminderMessage, SendResult } from "@/features/lembretes/canais/tipos";
import type { ReminderStatus } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, criarPaciente, resetDb } from "@/test/db";
import { avisosDaSuspensao, marcarCiente, recadosDeSuspensao, registrarLigacao } from "./avisos";
import { suspenderAtendimento } from "./suspender";

// Quarta-feira, 2 de dezembro de 2026. Horários em UTC (São Paulo = UTC−3).
const h = (hora: string): Date => new Date(`2026-12-02T${hora}:00Z`);
const AGORA = new Date("2026-12-01T13:00:00Z"); // véspera, 10h em São Paulo
const MANHA: Intervalo = { startsAt: h("11:00"), endsAt: h("15:00") }; // 8h às 12h
// Sexta-feira, 4 de dezembro, das 8h às 12h.
const MANHA_DE_SEXTA: Intervalo = { startsAt: new Date("2026-12-04T11:00:00Z"), endsAt: new Date("2026-12-04T15:00:00Z") };
const MARCADA_EM = new Date("2026-11-20T12:00:00Z");

class CanalQueGuarda implements NotificationChannel {
  readonly name = "console";
  readonly enviados: string[] = [];

  async send(mensagem: ReminderMessage): Promise<SendResult> {
    this.enviados.push(mensagem.body);
    return { status: "sent" };
  }
}

describe("avisos da suspensão", () => {
  let admin: Ator;
  let mariaId: string;

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    admin = { userId: (await criarAdmin()).id, role: "ADMIN" };
    mariaId = (await criarPaciente("Maria das Dores", "+5562900000001")).id;
  });

  async function consulta(patientId: string, startsAt: Date): Promise<string> {
    const resultado = await criarConsulta(admin, { patientId, startsAt }, MARCADA_EM);
    if (!resultado.ok) throw new Error("consulta deveria ter sido criada");
    return resultado.value.id;
  }

  async function suspender(intervalos: Intervalo[] = [MANHA]): Promise<string> {
    const resultado = await suspenderAtendimento(admin, intervalos, AGORA);
    if (!resultado.ok) throw new Error("suspensão deveria ter sido criada");
    return resultado.value.suspensionId;
  }

  const avisoDe = (patientId: string) =>
    db.reminder.findFirstOrThrow({ where: { patientId, kind: "ATENDIMENTO_SUSPENSO" } });

  /** Entrega antes os avisos de "consulta marcada", para o envio olhar só o da suspensão. */
  async function semAvisosAntigos(): Promise<void> {
    await db.reminder.deleteMany({ where: { kind: { not: "ATENDIMENTO_SUSPENSO" } } });
  }

  describe("envio", () => {
    it("envia o aviso sem consulta ligada, com o intervalo e a quantidade de consultas", async () => {
      await consulta(mariaId, h("12:00"));
      await consulta(mariaId, h("14:00"));
      await suspender();
      await semAvisosAntigos();
      const canal = new CanalQueGuarda();

      const resumo = await processarPendentes(AGORA, canal);

      expect(resumo).toMatchObject({ enviados: 1, ignorados: 0 });
      expect(await avisoDe(mariaId)).toMatchObject({ status: "ENVIADO", appointmentId: null });
      expect(canal.enviados[0]).toContain(
        "Olá, Maria. A Clínica Teste não terá atendimento na quarta-feira, 2 de dezembro, das 8h às 12h. " +
          "Suas consultas foram canceladas.",
      );
    });

    it("manda uma mensagem só para quem tem consulta em vários dias do lote, citando os dias", async () => {
      await consulta(mariaId, h("12:00"));
      await consulta(mariaId, new Date("2026-12-04T12:00:00Z"));
      await suspender([MANHA, MANHA_DE_SEXTA]);
      await semAvisosAntigos();
      const canal = new CanalQueGuarda();

      await processarPendentes(AGORA, canal);

      expect(canal.enviados).toHaveLength(1);
      expect(canal.enviados[0]).toContain(
        "A Clínica Teste não terá atendimento em 2 de dezembro e 4 de dezembro, das 8h às 12h. " +
          "Suas consultas foram canceladas.",
      );
    });

    it("cita só os dias do lote em que o paciente tinha consulta", async () => {
      await consulta(mariaId, new Date("2026-12-04T12:00:00Z"));
      await suspender([MANHA, MANHA_DE_SEXTA]);
      await semAvisosAntigos();
      const canal = new CanalQueGuarda();

      await processarPendentes(AGORA, canal);

      expect(canal.enviados[0]).toContain("não terá atendimento na sexta-feira, 4 de dezembro, das 8h às 12h.");
    });

    it.each<[string, WebPushChannel, ReminderStatus]>([
      ["sem chave do push → falhou", new WebPushChannel(null), "FALHOU"],
      ["sem aparelho inscrito → sem destino", new WebPushChannel(async () => undefined), "SEM_DESTINO"],
    ])("%s", async (_caso, canal, status) => {
      await consulta(mariaId, h("12:00"));
      await suspender();
      await semAvisosAntigos();

      await processarPendentes(AGORA, canal);

      expect((await avisoDe(mariaId)).status).toBe(status);
    });

    it("não envia para paciente desativado depois da suspensão", async () => {
      await consulta(mariaId, h("12:00"));
      await suspender();
      await semAvisosAntigos();
      await db.patient.update({ where: { id: mariaId }, data: { active: false } });

      await processarPendentes(AGORA, new ConsoleChannel("test"));

      expect(await avisoDe(mariaId)).toMatchObject({ status: "IGNORADO", error: "paciente removido" });
    });
  });

  describe("tela de avisos", () => {
    type Paciente = { nome: string; status: ReminderStatus; seenAt?: Date; calledAt?: Date };

    async function cenarioComTodasAsSituacoes(): Promise<string> {
      const pacientes: Paciente[] = [
        { nome: "Ana Sem Destino", status: "SEM_DESTINO" },
        { nome: "Bia Falhou", status: "FALHOU" },
        { nome: "Caio Enviando", status: "PENDENTE" },
        { nome: "Davi Enviado", status: "ENVIADO" },
        { nome: "Eva Viu", status: "FALHOU", seenAt: AGORA },
        { nome: "Fábio Ligado", status: "ENVIADO", calledAt: AGORA },
        { nome: "Gil Ignorado", status: "IGNORADO" },
      ];
      const ids = await Promise.all(pacientes.map((p, i) => criarPaciente(p.nome, `+55629000001${i}0`)));
      await Promise.all(ids.map(({ id }) => consulta(id, h("12:00"))));
      const suspensionId = await suspender();
      await Promise.all(
        pacientes.map((p, i) =>
          db.reminder.updateMany({
            where: { patientId: ids[i]?.id, kind: "ATENDIMENTO_SUSPENSO" },
            data: { status: p.status, seenAt: p.seenAt, calledAt: p.calledAt, error: p.status === "IGNORADO" ? "paciente removido" : null },
          }),
        ),
      );
      return suspensionId;
    }

    it("põe cada paciente em uma lista só, na ordem de quem precisa de ligação", async () => {
      const suspensionId = await cenarioComTodasAsSituacoes();

      const tela = await avisosDaSuspensao(suspensionId);

      const nomes = Object.fromEntries(
        (tela?.listas ?? []).map((lista) => [lista.situacao, lista.avisos.map((a) => a.nomeDoPaciente)]),
      );
      expect(tela?.listas.map((l) => l.situacao)).toEqual([
        "precisa_ligar",
        "enviando",
        "enviado",
        "ciente",
        "avisado_por_telefone",
        "nao_enviado",
      ]);
      expect(nomes).toEqual({
        precisa_ligar: ["Ana Sem Destino", "Bia Falhou"],
        enviando: ["Caio Enviando"],
        enviado: ["Davi Enviado"],
        ciente: ["Eva Viu"],
        avisado_por_telefone: ["Fábio Ligado"],
        nao_enviado: ["Gil Ignorado"],
      });
      expect(tela?.total).toBe(7);
      const ignorado = tela?.listas.find((l) => l.situacao === "nao_enviado")?.avisos[0];
      expect(ignorado?.motivo).toBe("paciente removido");
    });

    it("mostra a consulta cancelada e os telefones, responsáveis primeiro", async () => {
      await db.patientGuardian.create({ data: { patientId: mariaId, name: "Joana (filha)", phone: "+5562900000077" } });
      await consulta(mariaId, h("12:00"));
      const suspensionId = await suspender();

      const aviso = (await avisosDaSuspensao(suspensionId))?.listas.find((l) => l.situacao === "enviando")?.avisos[0];

      expect(aviso).toMatchObject({
        nomeDoPaciente: "Maria das Dores",
        consultas: [h("12:00")],
        telefones: [
          { nome: "Joana (filha)", phone: "+5562900000077" },
          { nome: null, phone: "+5562900000001" },
        ],
      });
    });

    it("junta os dias do lote: um aviso por paciente, com as consultas de todos os dias", async () => {
      await consulta(mariaId, h("12:00"));
      await consulta(mariaId, new Date("2026-12-04T12:00:00Z"));
      const primeiroDia = await suspender([MANHA_DE_SEXTA, MANHA]);
      const sexta = await db.serviceSuspension.findFirstOrThrow({ where: { startsAt: MANHA_DE_SEXTA.startsAt } });

      const tela = await avisosDaSuspensao(sexta.id);

      expect(tela?.lote.map((dia) => dia.id)).toEqual([primeiroDia, sexta.id]);
      expect(tela?.total).toBe(1);
      expect(tela?.listas.find((l) => l.situacao === "enviando")?.avisos[0]).toMatchObject({
        consultas: [h("12:00"), new Date("2026-12-04T12:00:00Z")],
      });
    });

    it("“Já liguei” grava quem ligou e quando, e audita sem telefone", async () => {
      await consulta(mariaId, h("12:00"));
      const suspensionId = await suspender();
      const aviso = await avisoDe(mariaId);

      await registrarLigacao(admin, aviso.id, AGORA);
      await registrarLigacao(admin, aviso.id, h("09:00"));

      expect(await avisoDe(mariaId)).toMatchObject({ calledAt: AGORA, calledById: admin.userId });
      const auditorias = await db.auditLog.findMany({ where: { action: "atendimento.ja_liguei" } });
      expect(auditorias).toHaveLength(1);
      expect(auditorias[0]).toMatchObject({ entityId: aviso.id, details: { suspensionId } });
      expect(JSON.stringify(auditorias[0]?.details)).not.toContain("900000");
    });
  });

  describe("recado no Início", () => {
    it("mostra as consultas canceladas pela suspensão até o horário delas passar", async () => {
      const cancelada = await consulta(mariaId, h("12:00"));
      await suspender();

      expect(await recadosDeSuspensao(mariaId, AGORA)).toEqual([{ id: cancelada, startsAt: h("12:00") }]);
      expect(await recadosDeSuspensao(mariaId, h("12:00"))).toEqual([]);
    });

    it("não mostra recado de cancelamento comum", async () => {
      const id = await consulta(mariaId, h("12:00"));
      await db.appointment.update({ where: { id }, data: { status: "CANCELADA" } });

      expect(await recadosDeSuspensao(mariaId, AGORA)).toEqual([]);
    });

    it("marca “ciente” enquanto ainda há recado de algum dia do lote", async () => {
      await consulta(mariaId, h("12:00"));
      await consulta(mariaId, new Date("2026-12-04T12:00:00Z"));
      await suspender([MANHA, MANHA_DE_SEXTA]);

      // Depois da consulta de quarta, o aviso (ligado à quarta) ainda vale pela de sexta.
      expect(await marcarCiente(mariaId, h("13:00"))).toBe(1);
    });

    it("marca “ciente” uma vez só e só enquanto o recado aparece", async () => {
      await consulta(mariaId, h("12:00"));
      await suspender();

      expect(await marcarCiente(mariaId, h("13:00"))).toBe(0); // a consulta já teria passado
      expect(await marcarCiente(mariaId, AGORA)).toBe(1);
      expect(await marcarCiente(mariaId, h("09:00"))).toBe(0);
      expect((await avisoDe(mariaId)).seenAt).toEqual(AGORA);
    });
  });
});
