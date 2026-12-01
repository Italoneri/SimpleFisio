import { beforeEach, describe, expect, it } from "vitest";
import { criarConsulta, type Ator } from "@/features/agenda/consultas";
import { listarAuditoria } from "@/features/auditoria/consulta";
import { contarMais, darNota } from "@/features/avaliacoes/avaliacoes";
import { createPatientSession, resolveSession } from "@/features/auth/sessao";
import { diaLocal, somarMinutos } from "@/lib/datas";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, resetDb } from "@/test/db";
import { criarPaciente } from "./cadastro";
import { anonimizarPaciente, encerrarSessoes, excluirPaciente, exportarPaciente } from "./lgpd";

const TELEFONE = "+5562900000001";
const OUTRO_TELEFONE = "+5562900000002";
const TELEFONE_DA_FILHA = "+5562900000077";
const AGORA = new Date("2026-11-20T15:00:00Z");
const DIA = 24 * 60;
const ONTEM = somarMinutos(AGORA, -DIA);
const AMANHA = somarMinutos(AGORA, DIA);

const OPERACOES = [
  ["exportar", "paciente.exportar", exportarPaciente],
  ["encerrar sessões", "paciente.encerrar_sessoes", encerrarSessoes],
  ["anonimizar", "paciente.anonimizar", anonimizarPaciente],
  ["excluir", "paciente.excluir", excluirPaciente],
] as const;

describe("LGPD", () => {
  let admin: Ator;
  let mariaId: string;
  let joseId: string;

  async function cadastrar(name: string, phone: string): Promise<string> {
    const criado = await criarPaciente(admin, { name, phone, responsaveis: [] });
    if (!criado.ok) throw new Error("paciente deveria ter sido cadastrado");
    return criado.value.id;
  }

  async function marcar(patientId: string, startsAt: Date): Promise<string> {
    const marcada = await criarConsulta(admin, { patientId, startsAt }, somarMinutos(startsAt, -2 * DIA));
    if (!marcada.ok) throw new Error("consulta deveria ter sido criada");
    return marcada.value.id;
  }

  const inscrever = (patientId: string, aparelho: string, viaPhone = TELEFONE) =>
    db.pushSubscription.create({
      data: { patientId, endpoint: `https://fcm.googleapis.com/fcm/send/${aparelho}`, p256dh: "p", auth: "a", viaPhone },
    });

  /** Filha responsável pela Maria e pelo José, com sessão vendo a Maria e aparelho nos dois. */
  async function filhaQueAcompanhaOsDois(): Promise<{ token: string }> {
    for (const patientId of [mariaId, joseId]) {
      await db.patientGuardian.create({ data: { patientId, name: "Ana Filha", phone: TELEFONE_DA_FILHA } });
      await inscrever(patientId, "aparelho-da-filha", TELEFONE_DA_FILHA);
    }
    return createPatientSession(mariaId, TELEFONE_DA_FILHA, AGORA);
  }

  const desafioOtp = (phone: string) =>
    db.otpChallenge.create({ data: { phone, codeHash: "hash", expiresAt: somarMinutos(AGORA, 10) } });

  /** Maria, Ana e Beto avaliam a consulta de ontem: Maria e Ana com nota e comentário, Beto dispensa. */
  async function avaliacoesDaFamilia(): Promise<string> {
    const consultaId = await marcar(mariaId, ONTEM);
    const ana = await db.patientGuardian.create({ data: { patientId: mariaId, name: "Ana Filha", phone: TELEFONE_DA_FILHA } });
    const beto = await db.patientGuardian.create({ data: { patientId: mariaId, name: "Beto Neto", phone: "+5562900000088" } });
    const sessao = (verifiedPhone: string) => ({ kind: "PATIENT" as const, sessionId: "s", patientId: mariaId, verifiedPhone });
    const depois = somarMinutos(ONTEM, 120);
    await darNota(sessao(TELEFONE), consultaId, 5, depois);
    await contarMais(sessao(TELEFONE), consultaId, { temas: ["ATENDIMENTO"], comentario: "Ótimo", querContato: false }, depois);
    await darNota(sessao(ana.phone), consultaId, 2, depois);
    await contarMais(sessao(ana.phone), consultaId, { temas: ["RECEPCAO"], comentario: "Demorou", querContato: true }, depois);
    await darNota(sessao(beto.phone), consultaId, null, depois);
    return consultaId;
  }

  const auditoriaDoPaciente = (id: string) =>
    db.auditLog.findMany({ where: { entityType: "Patient", entityId: id }, orderBy: { createdAt: "asc" } });

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    admin = { userId: (await criarAdmin()).id, role: "ADMIN" };
    mariaId = await cadastrar("Maria das Dores", TELEFONE);
    joseId = await cadastrar("José Silva", OUTRO_TELEFONE);
  });

  describe("anonimizar", () => {
    it("apaga nome e telefone e marca a data", async () => {
      expect(await anonimizarPaciente(admin, mariaId, AGORA)).toEqual({ ok: true, value: undefined });

      expect(await db.patient.findUniqueOrThrow({ where: { id: mariaId } })).toMatchObject({
        name: null,
        phone: null,
        active: false,
        anonymizedAt: AGORA,
      });
    });

    it("apaga sessões, aparelhos e códigos de entrada, e a sessão viva deixa de valer", async () => {
      const { token } = await createPatientSession(mariaId, TELEFONE, AGORA);
      await inscrever(mariaId, "aparelho-1");
      await desafioOtp(TELEFONE);

      await anonimizarPaciente(admin, mariaId, AGORA);

      expect(await db.session.count()).toBe(0);
      expect(await db.pushSubscription.count()).toBe(0);
      expect(await db.otpChallenge.count({ where: { phone: TELEFONE } })).toBe(0);
      expect(await resolveSession(token, AGORA)).toBeNull();
    });

    it("mantém as consultas passadas, sem identidade, e cancela as futuras", async () => {
      const passada = await marcar(mariaId, ONTEM);
      const futura = await marcar(mariaId, AMANHA);

      await anonimizarPaciente(admin, mariaId, AGORA);

      expect(await db.appointment.findUniqueOrThrow({ where: { id: passada } })).toMatchObject({
        patientId: mariaId,
        status: "AGENDADA",
      });
      expect(await db.appointment.findUniqueOrThrow({ where: { id: futura } })).toMatchObject({ status: "CANCELADA" });
    });

    it("não mexe em outro paciente", async () => {
      await createPatientSession(joseId, OUTRO_TELEFONE, AGORA);
      await inscrever(joseId, "aparelho-do-jose", OUTRO_TELEFONE);
      await desafioOtp(OUTRO_TELEFONE);
      const consultaDoJose = await marcar(joseId, AMANHA);

      await anonimizarPaciente(admin, mariaId, AGORA);

      expect(await db.patient.findUniqueOrThrow({ where: { id: joseId } })).toMatchObject({
        name: "José Silva",
        phone: OUTRO_TELEFONE,
      });
      expect(await db.session.count({ where: { patientId: joseId } })).toBe(1);
      expect(await db.pushSubscription.count({ where: { patientId: joseId } })).toBe(1);
      // O código criado no cadastro e o gerado depois.
      expect(await db.otpChallenge.count({ where: { phone: OUTRO_TELEFONE } })).toBe(2);
      expect(await db.appointment.findUniqueOrThrow({ where: { id: consultaDoJose } })).toMatchObject({
        status: "AGENDADA",
      });
    });

    it("não derruba a filha responsável no outro paciente, e apaga todos os aparelhos e responsáveis da Maria", async () => {
      const { token } = await filhaQueAcompanhaOsDois();

      await anonimizarPaciente(admin, mariaId, AGORA);

      expect(await resolveSession(token, AGORA)).toMatchObject({ patientId: joseId, verifiedPhone: TELEFONE_DA_FILHA });
      expect(await db.pushSubscription.findMany({ select: { patientId: true } })).toEqual([{ patientId: joseId }]);
      expect(await db.patientGuardian.findMany({ select: { patientId: true } })).toEqual([{ patientId: joseId }]);
    });

    it("recusa anonimizar duas vezes", async () => {
      await anonimizarPaciente(admin, mariaId, AGORA);

      expect(await anonimizarPaciente(admin, mariaId, AGORA)).toEqual({ ok: false, error: "nao_encontrado" });
    });
  });

  describe("avaliações", () => {
    it("anonimizarApagaComentarioEMantemNota", async () => {
      await avaliacoesDaFamilia();
      const antes = await db.appointmentFeedback.findMany({ orderBy: { createdAt: "asc" } });

      await anonimizarPaciente(admin, mariaId, AGORA);

      const depois = await db.appointmentFeedback.findMany({ orderBy: { createdAt: "asc" } });
      expect(depois).toHaveLength(3);
      depois.forEach((linha, i) => {
        const original = antes[i];
        expect(linha.rating).toBe(original?.rating);
        expect(linha.topics).toEqual(original?.topics);
        expect(linha.comment).toBeNull();
        expect(linha.wantsContact).toBe(false);
        expect(linha.guardianId).toBeNull();
        expect(linha.commentErasedAt).toEqual(original?.comment === null ? null : AGORA);
      });
      expect(depois.filter((l) => l.commentErasedAt !== null)).toHaveLength(2);
    });

    it("excluirApagaAsAvaliacoes", async () => {
      await avaliacoesDaFamilia();

      await excluirPaciente(admin, mariaId, AGORA);

      expect(await db.appointmentFeedback.count()).toBe(0);
    });
  });

  describe("excluir", () => {
    it("remove o paciente e tudo ligado a ele", async () => {
      await createPatientSession(mariaId, TELEFONE, AGORA);
      await inscrever(mariaId, "aparelho-1");
      await desafioOtp(TELEFONE);
      await marcar(mariaId, ONTEM);
      await marcar(mariaId, AMANHA);

      expect(await excluirPaciente(admin, mariaId)).toEqual({ ok: true, value: undefined });

      expect(await db.patient.findUnique({ where: { id: mariaId } })).toBeNull();
      expect(await db.appointment.count({ where: { patientId: mariaId } })).toBe(0);
      expect(await db.reminder.count({ where: { patientId: mariaId } })).toBe(0);
      expect(await db.session.count()).toBe(0);
      expect(await db.pushSubscription.count()).toBe(0);
      expect(await db.otpChallenge.count({ where: { phone: TELEFONE } })).toBe(0);
    });

    it("deixa uma única linha de auditoria, só com o id", async () => {
      await excluirPaciente(admin, mariaId);

      expect(await auditoriaDoPaciente(mariaId)).toMatchObject([
        { action: "paciente.excluir", actorUserId: admin.userId, entityId: mariaId, details: {} },
      ]);
    });

    it("não mexe em outro paciente", async () => {
      const consultaDoJose = await marcar(joseId, AMANHA);

      await excluirPaciente(admin, mariaId);

      expect(await db.patient.count()).toBe(1);
      expect(await db.appointment.findUnique({ where: { id: consultaDoJose } })).not.toBeNull();
      expect(await auditoriaDoPaciente(joseId)).toHaveLength(1);
    });

    it("não derruba a filha responsável no outro paciente", async () => {
      const { token } = await filhaQueAcompanhaOsDois();

      await excluirPaciente(admin, mariaId);

      expect(await resolveSession(token, AGORA)).toMatchObject({ patientId: joseId });
      expect(await db.pushSubscription.count({ where: { viaPhone: TELEFONE_DA_FILHA } })).toBe(1);
    });

    it("exclui também um paciente já anonimizado", async () => {
      await anonimizarPaciente(admin, mariaId, AGORA);

      expect(await excluirPaciente(admin, mariaId)).toMatchObject({ ok: true });
      expect(await db.patient.findUnique({ where: { id: mariaId } })).toBeNull();
    });
  });

  describe("encerrar sessões", () => {
    it("derruba as sessões e remove os aparelhos que recebiam lembretes", async () => {
      const { token } = await createPatientSession(mariaId, TELEFONE, AGORA);
      await createPatientSession(mariaId, TELEFONE, AGORA);
      await inscrever(mariaId, "aparelho-1");
      await createPatientSession(joseId, OUTRO_TELEFONE, AGORA);
      await inscrever(joseId, "aparelho-do-jose", OUTRO_TELEFONE);

      const resultado = await encerrarSessoes(admin, mariaId);

      expect(resultado).toEqual({ ok: true, value: { sessoes: 2, aparelhos: 1 } });
      expect(await resolveSession(token, AGORA)).toBeNull();
      expect(await db.session.count({ where: { patientId: joseId } })).toBe(1);
      expect(await db.pushSubscription.count({ where: { patientId: joseId } })).toBe(1);
    });

    it("derruba também a sessão de quem divide o mesmo celular, que poderia trocar de pessoa sem código", async () => {
      const conjugeId = await cadastrar("João das Dores", TELEFONE);
      const { token } = await createPatientSession(conjugeId, TELEFONE, AGORA);

      const resultado = await encerrarSessoes(admin, mariaId);

      expect(resultado).toEqual({ ok: true, value: { sessoes: 1, aparelhos: 0 } });
      expect(await resolveSession(token, AGORA)).toBeNull();
    });

    it("mantém as sessões e os aparelhos dos responsáveis", async () => {
      const { token } = await filhaQueAcompanhaOsDois();
      await inscrever(mariaId, "aparelho-1");

      expect(await encerrarSessoes(admin, mariaId)).toEqual({ ok: true, value: { sessoes: 0, aparelhos: 1 } });

      expect(await resolveSession(token, AGORA)).toMatchObject({ patientId: mariaId });
      expect(await db.pushSubscription.count({ where: { viaPhone: TELEFONE_DA_FILHA } })).toBe(2);
    });

    it("recusa paciente sem celular próprio (o botão nem aparece)", async () => {
      await db.patientGuardian.create({ data: { patientId: mariaId, name: "Ana Filha", phone: TELEFONE_DA_FILHA } });
      await db.patient.update({ where: { id: mariaId }, data: { phone: null } });

      expect(await encerrarSessoes(admin, mariaId)).toEqual({ ok: false, error: "nao_encontrado" });
    });

    it("mantém o cadastro e as consultas", async () => {
      const consulta = await marcar(mariaId, AMANHA);

      await encerrarSessoes(admin, mariaId);

      expect(await db.patient.findUniqueOrThrow({ where: { id: mariaId } })).toMatchObject({ phone: TELEFONE });
      expect(await db.appointment.findUniqueOrThrow({ where: { id: consulta } })).toMatchObject({ status: "AGENDADA" });
    });
  });

  describe("exportar", () => {
    it("traz nome, telefone, consultas e lembretes do paciente", async () => {
      await marcar(mariaId, AMANHA);

      const exportado = await exportarPaciente(admin, mariaId, AGORA);

      if (!exportado.ok) throw new Error("exportação deveria funcionar");
      expect(exportado.value).toMatchObject({
        geradoEm: AGORA.toISOString(),
        paciente: { id: mariaId, nome: "Maria das Dores", telefone: TELEFONE },
        responsaveis: [],
        consultas: [{ inicio: AMANHA.toISOString(), status: "AGENDADA", respostaDoPaciente: null }],
      });
      expect(exportado.value.lembretes.map((lembrete) => lembrete.tipo)).toContain("CRIADA");
    });

    it("traz os responsáveis, com nome e celular", async () => {
      await db.patientGuardian.create({ data: { patientId: mariaId, name: "Ana Filha", phone: TELEFONE_DA_FILHA } });

      const exportado = await exportarPaciente(admin, mariaId, AGORA);

      expect(exportado.ok && exportado.value.responsaveis).toEqual([{ nome: "Ana Filha", telefone: TELEFONE_DA_FILHA }]);
    });

    it("exportaAsAvaliacoes", async () => {
      await avaliacoesDaFamilia();

      const exportado = await exportarPaciente(admin, mariaId, AGORA);

      if (!exportado.ok) throw new Error("exportação deveria funcionar");
      const dia = diaLocal(ONTEM);
      expect(exportado.value.avaliacoes.map((a) => [a.quemRespondeu, a.nota, a.diaDaConsulta])).toEqual([
        ["paciente", 5, dia],
        ["Ana Filha", 2, dia],
        ["Beto Neto", null, dia],
      ]);
      expect(exportado.value.avaliacoes[0]).toMatchObject({
        temas: ["ATENDIMENTO"],
        comentario: "Ótimo",
        pediuContato: false,
      });
      expect(exportado.value.avaliacoes[1]).toMatchObject({ temas: ["RECEPCAO"], comentario: "Demorou", pediuContato: true });
      expect(exportado.value.avaliacoes[2]).toMatchObject({ temas: [], comentario: null, pediuContato: false });
    });

    it("não traz nada de outro paciente", async () => {
      await marcar(mariaId, AMANHA);
      await marcar(joseId, somarMinutos(AMANHA, DIA));

      const exportado = await exportarPaciente(admin, mariaId, AGORA);

      const json = JSON.stringify(exportado);
      expect(json).not.toContain("José");
      expect(json).not.toContain(OUTRO_TELEFONE);
      expect(json).not.toContain(joseId);
    });

    it("não exporta paciente anonimizado", async () => {
      await anonimizarPaciente(admin, mariaId, AGORA);

      expect(await exportarPaciente(admin, mariaId, AGORA)).toEqual({ ok: false, error: "nao_encontrado" });
    });
  });

  describe.each(OPERACOES)("%s", (_nome, action, operacao) => {
    it("grava auditoria com quem fez, sem telefone", async () => {
      await createPatientSession(mariaId, TELEFONE, AGORA);
      await inscrever(mariaId, "aparelho-1");

      await operacao(admin, mariaId);

      const linhas = await auditoriaDoPaciente(mariaId);
      expect(linhas.at(-1)).toMatchObject({ action, actorUserId: admin.userId, entityId: mariaId });
      expect(JSON.stringify(linhas.at(-1)?.details)).not.toMatch(/62\D*9\D*0000\D*0001|\*{4}/);
    });

    it("responde não encontrado para paciente que não existe", async () => {
      expect(await operacao(admin, "nao-existe")).toEqual({ ok: false, error: "nao_encontrado" });
    });
  });

  it.each([
    ["anonimizar", anonimizarPaciente],
    ["excluir", excluirPaciente],
  ] as const)("ao %s, tira o telefone mascarado das linhas antigas de auditoria", async (_nome, operacao) => {
    expect(JSON.stringify(await auditoriaDoPaciente(mariaId))).toContain("(62) 9****-0001");

    await operacao(admin, mariaId);

    expect(JSON.stringify(await db.auditLog.findMany())).not.toContain("9****-0001");
  });

  describe("tela de auditoria", () => {
    it("lista do mais recente para o mais antigo, com o nome de quem fez", async () => {
      await encerrarSessoes(admin, mariaId);

      const { itens, total } = await listarAuditoria({ pagina: 1 });

      expect(total).toBe(3);
      expect(itens[0]).toMatchObject({ action: "paciente.encerrar_sessoes", actor: { name: expect.any(String) } });
      expect(itens.at(-1)).toMatchObject({ action: "paciente.criar" });
    });

    it("pagina o resultado", async () => {
      await db.auditLog.createMany({
        data: Array.from({ length: 60 }, (_, n) => ({ action: "teste.acao", entityType: "Teste", entityId: String(n) })),
      });

      const primeira = await listarAuditoria({ pagina: 1 });
      const ultima = await listarAuditoria({ pagina: primeira.paginas });

      expect(primeira.itens.length).toBeLessThan(62);
      expect(primeira.paginas).toBeGreaterThan(1);
      expect(ultima.itens.length).toBeGreaterThan(0);
    });
  });
});
