import { beforeEach, describe, expect, it } from "vitest";
import type { Ator } from "@/features/agenda/consultas";
import type { AppointmentStatus, FeedbackRespondent, FeedbackTopic, PatientResponse } from "@/generated/prisma/client";
import { deLocalParaUtc, diaLocal, somarMinutos } from "@/lib/datas";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, criarPaciente, resetDb } from "@/test/db";
import { lerPeriodoDasAvaliacoes } from "./regras";
import { exportarAvaliacoes, pediramContato, registrarLigacaoDaAvaliacao, respostasDoPeriodo, resumoDoPeriodo } from "./recepcao";

const AGORA = new Date("2026-12-03T18:00:00Z"); // quinta, 15h em São Paulo
const PERIODO = lerPeriodoDasAvaliacoes(undefined, undefined, AGORA);
const PACIENTE = "+5562900000002";
const RESPONSAVEL = "+5562900000031";

describe("avaliações na recepção", () => {
  let admin: Ator;
  let antoniaId: string;
  let anaId: string;
  let contador = 0;

  /** Consultas da mesma paciente não podem se sobrepor: cada uma começa um dia antes da anterior. */
  async function consulta(
    extra: { status?: AppointmentStatus; patientResponse?: PatientResponse; startsAt?: Date; patientId?: string } = {},
  ): Promise<string> {
    contador += 1;
    const startsAt = extra.startsAt ?? somarMinutos(AGORA, -(contador * 24 * 60 + 120));
    const criada = await db.appointment.create({
      data: {
        patientId: extra.patientId ?? antoniaId,
        startsAt,
        endsAt: somarMinutos(startsAt, 50),
        createdById: admin.userId,
        status: extra.status,
        patientResponse: extra.patientResponse,
      },
      select: { id: true },
    });
    return criada.id;
  }

  async function resposta(
    appointmentId: string,
    extra: {
      rating?: number | null;
      respondent?: FeedbackRespondent;
      topics?: FeedbackTopic[];
      comment?: string | null;
      wantsContact?: boolean;
      createdAt?: Date;
      commentErasedAt?: Date | null;
    } = {},
  ): Promise<string> {
    const doResponsavel = extra.respondent === "RESPONSAVEL";
    const criada = await db.appointmentFeedback.create({
      data: {
        appointmentId,
        patientId: antoniaId,
        respondent: extra.respondent ?? "PACIENTE",
        respondentKey: doResponsavel ? anaId : "paciente",
        guardianId: doResponsavel ? anaId : null,
        rating: extra.rating === undefined ? 5 : extra.rating,
        topics: extra.topics,
        comment: extra.comment,
        wantsContact: extra.wantsContact,
        createdAt: extra.createdAt,
        commentErasedAt: extra.commentErasedAt,
      },
      select: { id: true },
    });
    return criada.id;
  }

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    admin = { userId: (await criarAdmin()).id, role: "ADMIN" };
    antoniaId = (await criarPaciente("Antônia Pereira", PACIENTE)).id;
    anaId = (await db.patientGuardian.create({ data: { patientId: antoniaId, name: "Ana Pereira", phone: RESPONSAVEL } })).id;
    contador = 0;
  });

  describe("resumoDoPeriodo", () => {
    it("mediaContaCadaPessoa", async () => {
      const id = await consulta();
      await resposta(id, { rating: 5 });
      await resposta(id, { rating: 3, respondent: "RESPONSAVEL" });

      const resumo = await resumoDoPeriodo(PERIODO, AGORA);
      expect(resumo.total).toBe(2);
      expect(resumo.media).toBe(4);
      expect(resumo.mediaPacientes).toBe(5);
      expect(resumo.mediaResponsaveis).toBe(3);
    });

    it("consultaMarcadaComoFaltaSaiDoResumo", async () => {
      const id = await consulta();
      await resposta(id, { rating: 4 });
      await db.appointment.update({ where: { id }, data: { status: "FALTOU" } });

      expect((await resumoDoPeriodo(PERIODO, AGORA)).total).toBe(0);
      const { itens } = await respostasDoPeriodo(PERIODO, 1);
      expect(itens).toHaveLength(1);
      expect(itens[0]).toMatchObject({ nota: 4, situacao: "FALTOU" });
    });

    it("taxaIgnoraDispensas", async () => {
      await resposta(await consulta(), { rating: 5 });
      await resposta(await consulta(), { rating: null });
      await consulta();

      const resumo = await resumoDoPeriodo(PERIODO, AGORA);
      expect(resumo.consultas).toBe(3);
      expect(resumo.avaliadas).toBe(1);
    });

    it("taxaIgnoraConsultasQueNaoPodiamSerAvaliadas", async () => {
      await consulta({ status: "FALTOU" });
      await consulta({ status: "CANCELADA" });
      await consulta({ patientResponse: "NAO_VAI" });
      await consulta({ startsAt: somarMinutos(AGORA, -30) }); // ainda não terminou
      await consulta({ patientResponse: "VAI" });
      await consulta();

      const resumo = await resumoDoPeriodo(PERIODO, AGORA);
      expect(resumo.consultas).toBe(2);
      expect(resumo.avaliadas).toBe(0);
    });

    it("consultaAs22hDoUltimoDiaEntra", async () => {
      const tarde = deLocalParaUtc(PERIODO.ate, "22:00");
      const id = await consulta({ startsAt: tarde });
      await resposta(id, { rating: 5 });

      expect((await resumoDoPeriodo(PERIODO, AGORA)).total).toBe(1);
      expect((await respostasDoPeriodo(PERIODO, 1)).total).toBe(1);
    });

    it("deixaForaConsultasDeOutrosDias", async () => {
      const antes = deLocalParaUtc(PERIODO.desde, "00:00");
      await resposta(await consulta({ startsAt: somarMinutos(antes, -60) }), { rating: 5 });
      await resposta(await consulta({ startsAt: somarMinutos(PERIODO.fim, 60) }), { rating: 5 });

      expect((await resumoDoPeriodo(PERIODO, AGORA)).total).toBe(0);
      expect(diaLocal(PERIODO.inicio)).toBe(PERIODO.desde);
    });
  });

  describe("pediramContato", () => {
    it("mostraQuemRespondeu", async () => {
      const dela = await consulta();
      const doResponsavel = await consulta();
      const removido = await consulta();
      const pediu = { wantsContact: true, rating: 2 };
      await resposta(dela, { ...pediu, createdAt: new Date("2026-12-01T12:00:00Z") });
      await resposta(doResponsavel, { ...pediu, respondent: "RESPONSAVEL", createdAt: new Date("2026-12-02T12:00:00Z") });
      await resposta(removido, { ...pediu, respondent: "RESPONSAVEL", createdAt: new Date("2026-12-03T12:00:00Z") });
      await db.appointmentFeedback.update({ where: { appointmentId_respondentKey: { appointmentId: removido, respondentKey: anaId } }, data: { guardianId: null } });

      const pedidos = await pediramContato();
      expect(pedidos.map((p) => [p.quem, p.telefone])).toEqual([
        ["Antônia Pereira", PACIENTE],
        ["Ana Pereira (responsável por Antônia)", RESPONSAVEL],
        ["Responsável removido (paciente: Antônia)", PACIENTE],
      ]);
      expect(pedidos[0]).toMatchObject({ nota: 2, temas: [], comentario: null });
    });

    it("avisaQuandoOComentarioFoiApagado", async () => {
      await resposta(await consulta(), { wantsContact: true, commentErasedAt: AGORA });
      await resposta(await consulta(), { wantsContact: true, comment: "Texto" });

      const pedidos = await pediramContato();
      expect(pedidos.map((p) => [p.comentarioApagado, p.comentario])).toEqual([
        [true, null],
        [false, "Texto"],
      ]);
    });

    it("tiraQuemJaFoiLigadoOuNaoPediu", async () => {
      await resposta(await consulta(), { wantsContact: true, createdAt: new Date("2026-12-01T12:00:00Z") });
      await resposta(await consulta(), { wantsContact: false });
      const ligado = await resposta(await consulta(), { wantsContact: true, respondent: "RESPONSAVEL" });
      await db.appointmentFeedback.update({ where: { id: ligado }, data: { calledAt: AGORA, calledById: admin.userId } });

      expect(await pediramContato()).toHaveLength(1);
    });
  });

  describe("respostasDoPeriodo", () => {
    it("naoTrazNomeNemTelefone", async () => {
      await resposta(await consulta(), { rating: 5, comment: "Gostei muito." });
      await resposta(await consulta(), { rating: 4, respondent: "RESPONSAVEL" });
      await resposta(await consulta(), { rating: null });

      const { itens, total } = await respostasDoPeriodo(PERIODO, 1);
      expect(total).toBe(2);
      expect(itens).toHaveLength(2);
      const texto = JSON.stringify(itens);
      for (const proibido of ["Antônia", "Ana", "Pereira", "9000000"]) expect(texto).not.toContain(proibido);
    });

    it("marcaComentarioApagadoESituacao", async () => {
      await resposta(await consulta({ status: "CANCELADA" }), { commentErasedAt: AGORA });
      await resposta(await consulta(), { comment: "Texto" });

      const { itens } = await respostasDoPeriodo(PERIODO, 1);
      expect(itens.map((i) => [i.comentarioApagado, i.comentario, i.situacao])).toEqual([
        [false, "Texto", null],
        [true, null, "CANCELADA"],
      ]);
    });

    it("paginaDe20EmOrdemDaMaisRecente", async () => {
      for (let i = 0; i < 21; i += 1) {
        await resposta(await consulta(), { createdAt: somarMinutos(AGORA, -i - 1) });
      }

      const primeira = await respostasDoPeriodo(PERIODO, 1);
      const segunda = await respostasDoPeriodo(PERIODO, 2);
      expect([primeira.total, primeira.paginas, primeira.itens.length, segunda.itens.length]).toEqual([21, 2, 20, 1]);
    });

    it("trazQuemLigou", async () => {
      const id = await resposta(await consulta(), { wantsContact: true });
      await registrarLigacaoDaAvaliacao(admin, id, AGORA);

      const { itens } = await respostasDoPeriodo(PERIODO, 1);
      const { name } = await db.user.findUniqueOrThrow({ where: { id: admin.userId }, select: { name: true } });
      expect(itens[0]).toMatchObject({ ligouEm: AGORA, ligouQuem: name });
    });
  });

  describe("registrarLigacaoDaAvaliacao", () => {
    it("registrarLigacaoRecusaQuemNaoEAdmin", async () => {
      const id = await resposta(await consulta(), { wantsContact: true });
      const falso = { userId: admin.userId, role: "FISIOTERAPEUTA" } as unknown as Ator;

      expect(await registrarLigacaoDaAvaliacao(falso, id, AGORA)).toEqual({ ok: false, error: "proibido" });
      expect((await db.appointmentFeedback.findUniqueOrThrow({ where: { id } })).calledAt).toBeNull();
    });

    it("recusaIdQueNaoPediuContato", async () => {
      const id = await resposta(await consulta(), { wantsContact: false });

      expect(await registrarLigacaoDaAvaliacao(admin, id, AGORA)).toEqual({ ok: false, error: "nao_encontrado" });
      expect(await registrarLigacaoDaAvaliacao(admin, "nao-existe", AGORA)).toEqual({ ok: false, error: "nao_encontrado" });
    });

    it("naoSobrescreveLigacao", async () => {
      const outro = { userId: (await criarAdmin()).id, role: "ADMIN" } satisfies Ator;
      const id = await resposta(await consulta(), { wantsContact: true, comment: "Ligue para 62 90000-0002" });

      expect(await registrarLigacaoDaAvaliacao(admin, id, AGORA)).toEqual({ ok: true, value: undefined });
      expect(await registrarLigacaoDaAvaliacao(outro, id, somarMinutos(AGORA, 60))).toEqual({ ok: true, value: undefined });

      expect(await db.appointmentFeedback.findUniqueOrThrow({ where: { id } })).toMatchObject({
        calledAt: AGORA,
        calledById: admin.userId,
      });
      const auditorias = await db.auditLog.findMany({ where: { action: "avaliacao.ligou" } });
      expect(auditorias).toHaveLength(1);
      expect(auditorias[0]).toMatchObject({ entityType: "AppointmentFeedback", entityId: id, actorUserId: admin.userId });
      expect(JSON.stringify(auditorias[0]?.details)).not.toMatch(/9000|Ligue/);
    });
  });

  describe("exportarAvaliacoes", () => {
    it("exportarSemNomesNemTelefones", async () => {
      await resposta(await consulta(), { rating: 5, comment: "Gostei", topics: ["RECEPCAO"] });
      await resposta(await consulta({ status: "FALTOU" }), { rating: 2, respondent: "RESPONSAVEL", wantsContact: true });
      await resposta(await consulta(), { rating: null });

      const resultado = await exportarAvaliacoes(admin, PERIODO);

      if (!resultado.ok) throw new Error("exportação recusada");
      const csv = resultado.value;
      for (const proibido of ["Antônia", "Ana", "Pereira", "9000000", antoniaId, anaId]) expect(csv).not.toContain(proibido);
      const linhas = csv.split("\r\n");
      expect(linhas).toHaveLength(3);
      expect(csv).toContain('"Faltou"');
      const auditorias = await db.auditLog.findMany({ where: { action: "avaliacao.exportar" } });
      expect(auditorias).toHaveLength(1);
      expect(auditorias[0]?.details).toEqual({ desde: PERIODO.desde, ate: PERIODO.ate, linhas: 2 });
    });

    it("exportarRecusaQuemNaoEAdmin", async () => {
      const falso = { userId: admin.userId, role: "FISIOTERAPEUTA" } as unknown as Ator;
      expect(await exportarAvaliacoes(falso, PERIODO)).toEqual({ ok: false, error: "proibido" });
      expect(await db.auditLog.count({ where: { action: "avaliacao.exportar" } })).toBe(0);
    });
  });
});
