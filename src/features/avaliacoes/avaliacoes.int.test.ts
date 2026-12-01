import { beforeEach, describe, expect, it } from "vitest";
import type { PatientSession, StaffSession } from "@/features/auth/sessao";
import type { AppointmentStatus, PatientResponse } from "@/generated/prisma/client";
import { somarMinutos } from "@/lib/datas";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, criarPaciente, resetDb } from "@/test/db";
import {
  apagarComentariosAntigos,
  avaliacaoParaDetalhar,
  avaliacaoPendente,
  avaliacoesNoHistorico,
  consultaParaNota,
  consultaParaRefazer,
  contarMais,
  darNota,
  excluirAvaliacao,
  minhaAvaliacao,
  refazerNota,
  respostaDaPessoa,
  type Detalhes,
} from "./avaliacoes";
import type { Nota } from "./regras";

const AGORA = new Date("2026-12-03T18:00:00Z"); // quinta, 15h em São Paulo
const MAIS_NADA: Detalhes = { temas: [], comentario: "", querContato: false };

const sessao = (patientId: string, verifiedPhone: string): PatientSession => ({
  kind: "PATIENT",
  sessionId: "s",
  patientId,
  verifiedPhone,
});

describe("avaliação da consulta", () => {
  let adminId: string;
  let mariaId: string;
  let anaId: string;
  let betoId: string;
  let consultaId: string;
  let maria: PatientSession;
  let ana: PatientSession;

  async function criarConsultaDe(
    patientId: string,
    terminouHa: { minutos: number },
    extra: { status?: AppointmentStatus; patientResponse?: PatientResponse } = {},
  ): Promise<string> {
    const endsAt = somarMinutos(AGORA, -terminouHa.minutos);
    const consulta = await db.appointment.create({
      data: { patientId, startsAt: somarMinutos(endsAt, -50), endsAt, createdById: adminId, ...extra },
      select: { id: true },
    });
    return consulta.id;
  }

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    adminId = (await criarAdmin()).id;
    mariaId = (await criarPaciente("Maria das Dores", "+5562900000001")).id;
    anaId = (await db.patientGuardian.create({ data: { patientId: mariaId, name: "Ana", phone: "+5562900000031" } })).id;
    betoId = (await db.patientGuardian.create({ data: { patientId: mariaId, name: "Beto", phone: "+5562900000032" } })).id;
    consultaId = await criarConsultaDe(mariaId, { minutos: 60 });
    maria = sessao(mariaId, "+5562900000001");
    ana = sessao(mariaId, "+5562900000031");
  });

  const linhas = () => db.appointmentFeedback.findMany({ orderBy: { createdAt: "asc" } });

  it("criaUmaLinhaPorPessoa", async () => {
    const beto = sessao(mariaId, "+5562900000032");
    expect(await darNota(maria, consultaId, 5, AGORA)).toEqual({ ok: true, value: "gravada" });
    expect(await darNota(ana, consultaId, 4, AGORA)).toEqual({ ok: true, value: "gravada" });
    expect(await darNota(beto, consultaId, 3, AGORA)).toEqual({ ok: true, value: "gravada" });
    expect(await darNota(ana, consultaId, 1, AGORA)).toEqual({ ok: true, value: "ja_respondida" });

    const gravadas = await linhas();
    expect(gravadas.map((l) => [l.respondentKey, l.rating])).toEqual([
      ["paciente", 5],
      [anaId, 4],
      [betoId, 3],
    ]);
  });

  it("gravaUmaVezEmNotasSimultaneas", async () => {
    const resultados = await Promise.all([darNota(ana, consultaId, 4, AGORA), darNota(ana, consultaId, 2, AGORA)]);
    expect(resultados.every((r) => r.ok)).toBe(true);
    expect(await db.appointmentFeedback.count()).toBe(1);
  });

  it("recusaConsultaQueNaoPodeSerAvaliada", async () => {
    const outra = (await criarPaciente("Outra", "+5562900000002")).id;
    const casos: [string, string][] = [
      ["de outro paciente", await criarConsultaDe(outra, { minutos: 60 })],
      ["terminou há 8 dias", await criarConsultaDe(mariaId, { minutos: 8 * 24 * 60 })],
      ["faltou", await criarConsultaDe(mariaId, { minutos: 180 }, { status: "FALTOU" })],
      ["não vai", await criarConsultaDe(mariaId, { minutos: 300 }, { patientResponse: "NAO_VAI" })],
      ["ainda não terminou", await criarConsultaDe(mariaId, { minutos: -60 })],
    ];
    for (const [, id] of casos) {
      expect(await darNota(maria, id, 5, AGORA)).toEqual({ ok: false, error: "nao_pode_avaliar" });
    }
    expect(await db.appointmentFeedback.count()).toBe(0);
  });

  it("recusaResponsavelRemovido", async () => {
    await db.patientGuardian.delete({ where: { id: anaId } });
    expect(await darNota(ana, consultaId, 5, AGORA)).toEqual({ ok: false, error: "nao_pode_avaliar" });
  });

  it("dispensaGravaNotaNula", async () => {
    expect(await darNota(maria, consultaId, null, AGORA)).toEqual({ ok: true, value: "gravada" });
    expect((await linhas())[0]?.rating).toBeNull();
    expect(await avaliacaoPendente(maria, AGORA)).toBeNull();
  });

  it("avaliacaoPendentePorPessoa", async () => {
    await darNota(maria, consultaId, 5, AGORA);
    expect(await avaliacaoPendente(maria, AGORA)).toBeNull();
    expect((await avaliacaoPendente(ana, AGORA))?.appointmentId).toBe(consultaId);
  });

  it("contarMaisSoDepoisDaNotaEUmaVez", async () => {
    const detalhes: Detalhes = { temas: ["ATENDIMENTO", "RECEPCAO"], comentario: "  Gostei  ", querContato: true };
    expect(await contarMais(maria, consultaId, detalhes, AGORA)).toEqual({ ok: false, error: "nao_pode_detalhar" });

    await darNota(maria, consultaId, 2, AGORA);
    expect(await contarMais(maria, consultaId, detalhes, AGORA)).toEqual({ ok: true, value: "gravados" });
    const [linha] = await linhas();
    expect(linha).toMatchObject({
      topics: ["ATENDIMENTO", "RECEPCAO"],
      comment: "Gostei",
      wantsContact: true,
      detailsAt: AGORA,
    });
    expect(await contarMais(maria, consultaId, detalhes, AGORA)).toEqual({ ok: false, error: "nao_pode_detalhar" });

    await darNota(ana, consultaId, null, AGORA);
    expect(await contarMais(ana, consultaId, detalhes, AGORA)).toEqual({ ok: false, error: "nao_pode_detalhar" });
  });

  it("guardaCadaTemaUmaVez", async () => {
    await darNota(maria, consultaId, 5, AGORA);
    const repetidos: Detalhes = { ...MAIS_NADA, temas: ["RECEPCAO", "ATENDIMENTO", "RECEPCAO"] };
    expect(await contarMais(maria, consultaId, repetidos, AGORA)).toEqual({ ok: true, value: "gravados" });
    expect((await linhas())[0]?.topics).toEqual(["RECEPCAO", "ATENDIMENTO"]);
  });

  it("recusaComentarioLongo", async () => {
    await darNota(maria, consultaId, 5, AGORA);
    const longo = { ...MAIS_NADA, comentario: "a".repeat(501) };
    expect(await contarMais(maria, consultaId, longo, AGORA)).toEqual({ ok: false, error: "comentario_longo" });

    const comQuebras = { ...MAIS_NADA, comentario: "a\r\n".repeat(249).concat("ab") };
    expect(await contarMais(maria, consultaId, comQuebras, AGORA)).toEqual({ ok: true, value: "gravados" });
  });

  it("gravaDetalhesUmaVezEmEnviosSimultaneos", async () => {
    await darNota(maria, consultaId, 5, AGORA);
    const [a, b] = await Promise.all([
      contarMais(maria, consultaId, { ...MAIS_NADA, comentario: "primeiro" }, AGORA),
      contarMais(maria, consultaId, { ...MAIS_NADA, comentario: "segundo" }, AGORA),
    ]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    const vencedor = a.ok ? "primeiro" : "segundo";
    expect((await linhas())[0]?.comment).toBe(vencedor);
    expect(a.ok ? b : a).toEqual({ ok: false, error: "nao_pode_detalhar" });
  });

  it("detalhesVaziosNaoGravam", async () => {
    await darNota(maria, consultaId, 5, AGORA);
    const vazio = { temas: [], comentario: "   ", querContato: false };
    expect(await contarMais(maria, consultaId, vazio, AGORA)).toEqual({ ok: true, value: "vazio" });
    const [linha] = await linhas();
    expect(linha?.detailsAt).toBeNull();
    expect(linha?.comment).toBeNull();
    expect(await avaliacaoParaDetalhar(maria, consultaId)).not.toBeNull();
  });

  it("recusaSessaoDaEquipeSemGravarNada", async () => {
    await darNota(maria, consultaId, 5, AGORA);
    const equipe: StaffSession = { kind: "STAFF", sessionId: "s", userId: adminId, role: "ADMIN" };
    const antes = await linhas();
    const casos: [string, () => Promise<unknown>, unknown][] = [
      ["darNota", () => darNota(equipe, consultaId, 5, AGORA), { ok: false, error: "nao_pode_avaliar" }],
      ["contarMais", () => contarMais(equipe, consultaId, { ...MAIS_NADA, comentario: "oi" }, AGORA), { ok: false, error: "nao_pode_detalhar" }],
      ["avaliacaoPendente", () => avaliacaoPendente(equipe, AGORA), null],
      ["consultaParaNota", () => consultaParaNota(equipe, consultaId, AGORA), null],
      ["avaliacaoParaDetalhar", () => avaliacaoParaDetalhar(equipe, consultaId), null],
      ["respostaDaPessoa", () => respostaDaPessoa(equipe, consultaId), null],
    ];
    for (const [nome, chamar, esperado] of casos) {
      expect(await chamar(), nome).toEqual(esperado);
    }
    expect(await linhas()).toEqual(antes);
  });

  it("apagaSoComentariosComMaisDe12Meses", async () => {
    const dados = { patientId: mariaId, respondent: "PACIENTE", rating: 5, comment: "texto" } as const;
    const velha = await db.appointmentFeedback.create({
      data: { ...dados, appointmentId: consultaId, respondentKey: "paciente", createdAt: new Date("2025-10-29T12:00:00Z") },
    });
    const outraConsultaId = await criarConsultaDe(mariaId, { minutos: 60 * 24 });
    const recente = await db.appointmentFeedback.create({
      data: { ...dados, appointmentId: outraConsultaId, respondentKey: "paciente", createdAt: new Date("2025-12-29T12:00:00Z") },
    });

    expect(await apagarComentariosAntigos(new Date("2026-11-29T12:00:00Z"))).toBe(1);
    expect(await apagarComentariosAntigos(new Date("2026-11-29T12:00:00Z"))).toBe(0);

    expect(await db.appointmentFeedback.findUniqueOrThrow({ where: { id: velha.id } })).toMatchObject({
      comment: null,
      rating: 5,
      commentErasedAt: new Date("2026-11-29T12:00:00Z"),
    });
    expect(await db.appointmentFeedback.findUniqueOrThrow({ where: { id: recente.id } })).toMatchObject({
      comment: "texto",
      commentErasedAt: null,
    });
  });

  describe("no histórico", () => {
    const UM_DIA = 24 * 60;
    const consultaDoBanco = (id: string) => db.appointment.findUniqueOrThrow({ where: { id } });

    it("mostraSoAAvaliacaoDaPessoaNoHistorico", async () => {
      await darNota(maria, consultaId, 2, AGORA);
      await contarMais(maria, consultaId, { temas: ["ATENDIMENTO"], comentario: "Demorou", querContato: false }, AGORA);
      await darNota(ana, consultaId, 5, AGORA);

      const mapa = await avaliacoesNoHistorico(maria, [await consultaDoBanco(consultaId)], AGORA);
      expect(mapa.get(consultaId)).toEqual({
        avaliacao: { nota: 2, temas: ["ATENDIMENTO"], comentario: "Demorou", comentarioApagado: false, querContato: false },
        podeAvaliar: true,
      });
    });

    it("naoMostraAvaliacaoDeOutraPessoa", async () => {
      await darNota(maria, consultaId, 4, AGORA);
      const daAna = await minhaAvaliacao(ana, consultaId, AGORA);
      expect(daAna?.avaliacao).toBeNull();
      expect(daAna?.podeAvaliar).toBe(true);
    });

    it("recusaConsultaDeOutroPaciente", async () => {
      const outraId = (await criarPaciente("Outra", "+5562900000002")).id;
      const consultaDaOutra = await criarConsultaDe(outraId, { minutos: 60 });
      const outra = sessao(outraId, "+5562900000002");
      await darNota(outra, consultaDaOutra, 3, AGORA);

      expect(await minhaAvaliacao(maria, consultaDaOutra, AGORA)).toBeNull();
      expect(await consultaParaRefazer(maria, consultaDaOutra, AGORA)).toBeNull();
      expect(await refazerNota(maria, consultaDaOutra, 5, AGORA)).toEqual({ ok: false, error: "nao_pode_refazer" });
      expect(await excluirAvaliacao(maria, consultaDaOutra)).toEqual({ ok: false, error: "nao_pode_excluir" });
      expect(await db.appointmentFeedback.count()).toBe(1);
    });

    it("refazMantendoCriacaoELimpandoDetalhes", async () => {
      await darNota(maria, consultaId, 1, AGORA);
      await contarMais(maria, consultaId, { temas: ["RECEPCAO"], comentario: "Ruim", querContato: true }, AGORA);
      await db.appointmentFeedback.updateMany({ data: { calledAt: AGORA, calledById: adminId } });
      const [antes] = await linhas();

      const depois = somarMinutos(AGORA, UM_DIA);
      expect((await consultaParaRefazer(maria, consultaId, depois))?.id).toBe(consultaId);
      expect(await refazerNota(maria, consultaId, 5, depois)).toEqual({ ok: true, value: "refeita" });

      const [linha] = await linhas();
      expect(linha).toMatchObject({
        id: antes?.id,
        createdAt: antes?.createdAt,
        rating: 5,
        topics: [],
        comment: null,
        wantsContact: false,
        detailsAt: null,
        calledAt: null,
        calledById: null,
        commentErasedAt: null,
      });
      expect(await avaliacaoParaDetalhar(maria, consultaId)).toEqual({ startsAt: expect.any(Date), nota: 5 });
    });

    it("recusaRefazerForaDoPrazo", async () => {
      await darNota(maria, consultaId, 3, AGORA);
      const foraDoPrazo = somarMinutos(AGORA, 7 * UM_DIA);
      expect(await consultaParaRefazer(maria, consultaId, foraDoPrazo)).toBeNull();
      expect(await refazerNota(maria, consultaId, 5, foraDoPrazo)).toEqual({ ok: false, error: "nao_pode_refazer" });
      expect((await minhaAvaliacao(maria, consultaId, foraDoPrazo))?.podeAvaliar).toBe(false);
    });

    it("recusaRefazerSemAvaliacao", async () => {
      expect(await consultaParaRefazer(maria, consultaId, AGORA)).toBeNull();
      expect(await refazerNota(maria, consultaId, 5, AGORA)).toEqual({ ok: false, error: "nao_pode_refazer" });
      expect(await db.appointmentFeedback.count()).toBe(0);
    });

    it("refazerDispensandoGravaNotaNula", async () => {
      await darNota(maria, consultaId, 4, AGORA);
      expect(await refazerNota(maria, consultaId, null, AGORA)).toEqual({ ok: true, value: "refeita" });
      expect((await minhaAvaliacao(maria, consultaId, AGORA))?.avaliacao?.nota).toBeNull();
    });

    it("excluiSoAAvaliacaoDaPessoa", async () => {
      await darNota(maria, consultaId, 2, AGORA);
      await darNota(ana, consultaId, 4, AGORA);
      expect(await excluirAvaliacao(maria, consultaId)).toEqual({ ok: true, value: "excluida" });
      expect((await linhas()).map((l) => l.respondentKey)).toEqual([anaId]);
      expect(await minhaAvaliacao(maria, consultaId, AGORA)).toMatchObject({ avaliacao: null, podeAvaliar: true });
    });

    it("excluirDuasVezesNaoQuebra", async () => {
      await darNota(maria, consultaId, 2, AGORA);
      await excluirAvaliacao(maria, consultaId);
      expect(await excluirAvaliacao(maria, consultaId)).toEqual({ ok: true, value: "nada_para_excluir" });
    });

    it("mostraComentarioApagado", async () => {
      await darNota(maria, consultaId, 2, AGORA);
      await db.appointmentFeedback.updateMany({ data: { commentErasedAt: AGORA } });
      expect((await minhaAvaliacao(maria, consultaId, AGORA))?.avaliacao?.comentarioApagado).toBe(true);
    });
  });

  it.each<[Nota, boolean]>([
    [5, false],
    [4, false],
    [3, true],
  ])("ignoraPedidoDeContatoEmNotaAlta (nota %i)", async (nota, esperado) => {
    await darNota(maria, consultaId, nota, AGORA);
    await contarMais(maria, consultaId, { ...MAIS_NADA, querContato: true }, AGORA);
    expect((await linhas())[0]?.wantsContact).toBe(esperado);
  });

  it("avaliacaoParaDetalharDevolveANota", async () => {
    await darNota(maria, consultaId, 4, AGORA);
    expect(await avaliacaoParaDetalhar(maria, consultaId)).toEqual({ startsAt: expect.any(Date), nota: 4 });
  });
});
