import { beforeEach, describe, expect, it } from "vitest";
import type { Ator } from "@/features/agenda/consultas";
import { clinicCodeStatus, verifyOtp } from "@/features/auth/otp";
import { createPatientSession } from "@/features/auth/sessao";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, resetDb } from "@/test/db";
import { atualizarPaciente, criarPaciente, gerarCodigoDeAcesso } from "./cadastro";

const TELEFONE = "+5562900000001";
const OUTRO_TELEFONE = "+5562900000002";
const TELEFONE_DA_FILHA = "+5562900000077";
const MARIA = { name: "Maria das Dores", phone: TELEFONE, responsaveis: [] };

describe("código de acesso do paciente", () => {
  let admin: Ator;

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    admin = { userId: (await criarAdmin()).id, role: "ADMIN" };
  });

  const cadastrar = async (dados: Parameters<typeof criarPaciente>[1] = MARIA) => {
    const resultado = await criarPaciente(admin, dados);
    const primeiro = resultado.ok ? resultado.value.codigos[0] : undefined;
    if (!resultado.ok || !primeiro) throw new Error("esperava cadastrar o paciente");
    return { id: resultado.value.id, codigo: primeiro.codigo, codigos: resultado.value.codigos };
  };

  const geracoesNaAuditoria = () => db.auditLog.findMany({ where: { action: "paciente.gerar_codigo" } });

  it("cadastra o paciente e devolve um código que entra", async () => {
    const { codigo } = await cadastrar();

    expect(codigo.code).toMatch(/^\d{6}$/);
    expect(await verifyOtp({ phone: TELEFONE, code: codigo.code, ip: null })).toMatchObject({
      status: "ok",
      patients: [{ firstName: "Maria" }],
    });
  });

  it("registra no cadastro a validade do código, sem o código nem o telefone completo", async () => {
    const { id, codigo } = await cadastrar();

    const registros = await db.auditLog.findMany({ where: { entityId: id } });
    expect(registros).toMatchObject([
      { action: "paciente.criar", actorUserId: admin.userId, details: { codigoValidoAte: codigo.expiresAt.toISOString() } },
    ]);
    expect(JSON.stringify(registros)).not.toContain(codigo.code);
    expect(JSON.stringify(registros)).not.toContain(TELEFONE);
  });

  it("registra cada novo código na auditoria, sem o código nem o telefone", async () => {
    const { id } = await cadastrar();

    const novo = await gerarCodigoDeAcesso(admin, id);
    if (!novo.ok) throw new Error("esperava gerar o código");

    const registros = await geracoesNaAuditoria();
    expect(registros).toMatchObject([
      { actorUserId: admin.userId, entityType: "Patient", entityId: id, details: { validoAte: novo.value.expiresAt.toISOString() } },
    ]);
    expect(JSON.stringify(registros)).not.toContain(novo.value.code);
    expect(JSON.stringify(registros)).not.toMatch(/0001/);
  });

  it("gera um novo código e invalida o anterior", async () => {
    const { id, codigo: antigo } = await cadastrar();

    const novo = await gerarCodigoDeAcesso(admin, id);
    if (!novo.ok) throw new Error("esperava gerar o código");

    if (antigo.code !== novo.value.code) {
      expect(await verifyOtp({ phone: TELEFONE, code: antigo.code, ip: null })).toMatchObject({ status: "invalid" });
    }
    expect(await verifyOtp({ phone: TELEFONE, code: novo.value.code, ip: null })).toMatchObject({ status: "ok" });
  });

  it("gera código que vale para o casal no mesmo celular", async () => {
    await cadastrar();
    const jose = await cadastrar({ name: "José Silva", phone: TELEFONE, responsaveis: [] });

    const codigo = await gerarCodigoDeAcesso(admin, jose.id);
    if (!codigo.ok) throw new Error("esperava gerar o código");

    const entrada = await verifyOtp({ phone: TELEFONE, code: codigo.value.code, ip: null });
    expect(entrada.status === "ok" && entrada.patients.map((p) => p.firstName).sort()).toEqual(["José", "Maria"]);
  });

  describe("recusa gerar código", () => {
    const CASOS = [
      {
        caso: "para paciente que não existe",
        erro: "nao_encontrado",
        preparar: async () => ({ ator: admin, id: "nao-existe" }),
      },
      {
        caso: "para paciente anonimizado",
        erro: "nao_encontrado",
        preparar: async (id: string) => {
          await db.patient.update({ where: { id }, data: { name: null, phone: null, anonymizedAt: new Date() } });
          return { ator: admin, id };
        },
      },
      {
        caso: "para paciente inativo",
        erro: "inativo",
        preparar: async (id: string) => {
          await db.patient.update({ where: { id }, data: { active: false } });
          return { ator: admin, id };
        },
      },
    ] as const;

    it.each(CASOS)("$caso", async ({ erro, preparar }) => {
      const paciente = await cadastrar();
      const { ator, id } = await preparar(paciente.id);

      const resultado = await gerarCodigoDeAcesso(ator, id);

      expect(resultado).toEqual({ ok: false, error: erro });
      expect(await db.otpChallenge.count()).toBe(1);
      expect(await geracoesNaAuditoria()).toHaveLength(0);
    });
  });

  describe("com responsáveis", () => {
    it("gera um código para cada número cadastrado", async () => {
      const { codigos } = await cadastrar({
        ...MARIA,
        responsaveis: [{ name: "Ana Filha", phone: TELEFONE_DA_FILHA }],
      });

      expect(codigos.map((c) => c.para)).toEqual(["Maria das Dores", "Ana Filha"]);
      const [, daFilha] = codigos;
      expect(await verifyOtp({ phone: TELEFONE_DA_FILHA, code: daFilha?.codigo.code ?? "", ip: null })).toMatchObject({
        status: "ok",
        patients: [{ firstName: "Maria", acompanha: true }],
      });
    });

    it("cadastra paciente sem celular próprio quando há responsável", async () => {
      const { id, codigos } = await cadastrar({
        name: "Raimundo Costa",
        phone: null,
        responsaveis: [{ name: "Ana Filha", phone: TELEFONE_DA_FILHA }],
      });

      expect(await db.patient.findUniqueOrThrow({ where: { id } })).toMatchObject({ phone: null });
      expect(codigos).toHaveLength(1);
    });

    it.each([
      ["sem celular e sem responsável", { phone: null, responsaveis: [] }, "sem_contato"],
      ["com o celular do próprio paciente", { phone: TELEFONE, responsaveis: [{ name: "Ana", phone: TELEFONE }] }, "mesmo_numero_do_paciente"],
      [
        "com mais de 3 responsáveis",
        { phone: TELEFONE, responsaveis: ["1", "2", "3", "4"].map((n) => ({ name: `R${n}`, phone: `+556290000006${n}` })) },
        "limite",
      ],
      [
        "com o mesmo responsável duas vezes",
        { phone: TELEFONE, responsaveis: [{ name: "Ana", phone: TELEFONE_DA_FILHA }, { name: "Ana", phone: TELEFONE_DA_FILHA }] },
        "ja_cadastrado",
      ],
    ] as const)("recusa cadastro %s", async (_caso, contato, erro) => {
      const resultado = await criarPaciente(admin, { name: "Maria", ...contato, responsaveis: [...contato.responsaveis] });

      expect(resultado).toEqual({ ok: false, error: erro });
      expect(await db.patient.count()).toBe(0);
    });

    it("gera novo código para o número do responsável escolhido", async () => {
      const { id } = await cadastrar({ ...MARIA, responsaveis: [{ name: "Ana Filha", phone: TELEFONE_DA_FILHA }] });
      const filha = await db.patientGuardian.findFirstOrThrow();

      const novo = await gerarCodigoDeAcesso(admin, id, { guardianId: filha.id });
      if (!novo.ok) throw new Error("esperava gerar o código");

      expect(await verifyOtp({ phone: TELEFONE_DA_FILHA, code: novo.value.code, ip: null })).toMatchObject({ status: "ok" });
      expect(await clinicCodeStatus(TELEFONE)).not.toBeNull();
    });

    it("recusa trocar o celular do paciente para o de um responsável dele", async () => {
      const { id } = await cadastrar({ ...MARIA, responsaveis: [{ name: "Ana Filha", phone: TELEFONE_DA_FILHA }] });

      expect(await atualizarPaciente(admin, id, { name: MARIA.name, phone: TELEFONE_DA_FILHA })).toEqual({
        ok: false,
        error: "mesmo_numero_do_paciente",
      });
    });
  });

  describe("troca do celular próprio", () => {
    it("o número antigo perde sessões, códigos e aparelhos; o responsável continua", async () => {
      const { id } = await cadastrar({ ...MARIA, responsaveis: [{ name: "Ana Filha", phone: TELEFONE_DA_FILHA }] });
      await createPatientSession(id, TELEFONE);
      await createPatientSession(id, TELEFONE_DA_FILHA);
      const aparelho = (phone: string, nome: string) =>
        db.pushSubscription.create({
          data: { patientId: id, endpoint: `https://fcm.googleapis.com/x/${nome}`, p256dh: "p", auth: "a", viaPhone: phone },
        });
      await aparelho(TELEFONE, "maria");
      await aparelho(TELEFONE_DA_FILHA, "filha");

      await atualizarPaciente(admin, id, { name: MARIA.name, phone: OUTRO_TELEFONE });

      expect(await db.session.findMany({ select: { verifiedPhone: true } })).toEqual([{ verifiedPhone: TELEFONE_DA_FILHA }]);
      expect(await db.pushSubscription.findMany({ select: { viaPhone: true } })).toEqual([{ viaPhone: TELEFONE_DA_FILHA }]);
      expect(await clinicCodeStatus(TELEFONE)).toBeNull();
      expect(await clinicCodeStatus(TELEFONE_DA_FILHA)).not.toBeNull();
    });

    it("o cônjuge que divide o número antigo continua com acesso e com o código", async () => {
      const maria = await cadastrar();
      const jose = await cadastrar({ name: "José Silva", phone: TELEFONE, responsaveis: [] });
      const vendoMaria = await createPatientSession(maria.id, TELEFONE);
      await createPatientSession(jose.id, TELEFONE);

      await atualizarPaciente(admin, maria.id, { name: MARIA.name, phone: OUTRO_TELEFONE });

      const sessoes = await db.session.findMany({ select: { patientId: true } });
      expect(sessoes.map((s) => s.patientId)).toEqual([jose.id, jose.id]);
      expect(vendoMaria.token).toBeTruthy();
      expect(await clinicCodeStatus(TELEFONE)).not.toBeNull();
    });
  });

  it("derruba o código do número antigo quando o celular muda", async () => {
    const { id } = await cadastrar();
    expect(await clinicCodeStatus(TELEFONE)).not.toBeNull();

    await atualizarPaciente(admin, id, { name: MARIA.name, phone: OUTRO_TELEFONE });

    expect(await clinicCodeStatus(TELEFONE)).toBeNull();
  });

  it("mantém o código quando só o nome muda", async () => {
    const { id } = await cadastrar();

    await atualizarPaciente(admin, id, { name: "Maria D. Souza", phone: TELEFONE });

    expect(await clinicCodeStatus(TELEFONE)).not.toBeNull();
  });
});
