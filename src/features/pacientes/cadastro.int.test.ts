import { beforeEach, describe, expect, it } from "vitest";
import type { Ator } from "@/features/agenda/consultas";
import { clinicCodeStatus, verifyOtp } from "@/features/auth/otp";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, criarProfissional, resetDb } from "@/test/db";
import { atualizarPaciente, criarPaciente, gerarCodigoDeAcesso } from "./cadastro";

const TELEFONE = "+5562900000001";
const OUTRO_TELEFONE = "+5562900000002";
const MARIA = { name: "Maria das Dores", phone: TELEFONE };

describe("código de acesso do paciente", () => {
  let admin: Ator;

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    admin = { userId: (await criarAdmin()).id, role: "ADMIN" };
  });

  const cadastrar = async (dados = MARIA) => {
    const resultado = await criarPaciente(admin, dados);
    if (!resultado.ok) throw new Error("esperava cadastrar o paciente");
    return resultado.value;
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
    const jose = await cadastrar({ name: "José Silva", phone: TELEFONE });

    const codigo = await gerarCodigoDeAcesso(admin, jose.id);
    if (!codigo.ok) throw new Error("esperava gerar o código");

    const entrada = await verifyOtp({ phone: TELEFONE, code: codigo.value.code, ip: null });
    expect(entrada.status === "ok" && entrada.patients.map((p) => p.firstName).sort()).toEqual(["José", "Maria"]);
  });

  describe("recusa gerar código", () => {
    const profissional = async (): Promise<Ator> => ({
      userId: (await criarProfissional()).id,
      role: "PROFISSIONAL",
    });

    const CASOS = [
      {
        caso: "para profissional",
        erro: "proibido",
        preparar: async (id: string) => ({ ator: await profissional(), id }),
      },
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
