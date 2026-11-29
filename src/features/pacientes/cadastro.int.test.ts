import { beforeEach, describe, expect, it } from "vitest";
import type { Ator } from "@/features/agenda/consultas";
import { clinicCodeStatus, verifyOtp, type CodigoEmitido } from "@/features/auth/otp";
import { createPatientSession } from "@/features/auth/sessao";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, resetDb } from "@/test/db";
import { atualizarPaciente, criarPaciente, gerarCodigoDeAcesso } from "./cadastro";
import type { CodigosDosResponsaveis } from "./responsaveis";

const TELEFONE = "+5562900000001";
const OUTRO_TELEFONE = "+5562900000002";
const TELEFONE_DA_FILHA = "+5562900000077";
const TELEFONE_DA_OUTRA_FILHA = "+5562900000078";
const MARIA = { name: "Maria das Dores", phone: TELEFONE, responsaveis: [] };
const MARIA_COM_FILHAS = {
  ...MARIA,
  responsaveis: [
    { name: "Ana Filha", phone: TELEFONE_DA_FILHA },
    { name: "Bia Filha", phone: TELEFONE_DA_OUTRA_FILHA },
  ],
};

function exigir<T>(valor: T | null): T {
  if (valor === null) throw new Error("esperava um código");
  return valor;
}

function compartilhadoDe(codigos: CodigosDosResponsaveis | null): CodigoEmitido {
  return exigir(exigir(codigos).compartilhado);
}

function separadoDe(codigos: CodigosDosResponsaveis | null, nome: string): CodigoEmitido {
  const separado = exigir(codigos).separados.find((s) => s.nome === nome);
  if (!separado) throw new Error(`esperava o código só de ${nome}`);
  return separado.codigo;
}

const entrar = (phone: string, code: string) => verifyOtp({ phone, code, ip: null });

describe("código de acesso do paciente", () => {
  let admin: Ator;

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    admin = { userId: (await criarAdmin()).id, role: "ADMIN" };
  });

  const cadastrar = async (dados: Parameters<typeof criarPaciente>[1] = MARIA) => {
    const resultado = await criarPaciente(admin, dados);
    if (!resultado.ok) throw new Error("esperava cadastrar o paciente");
    return resultado.value;
  };

  const cadastrarComCodigo = async (dados: Parameters<typeof criarPaciente>[1] = MARIA) => {
    const { id, codigos } = await cadastrar(dados);
    return { id, codigo: exigir(codigos.paciente) };
  };

  const gerarDoPaciente = async (id: string): Promise<CodigoEmitido> => {
    const novo = await gerarCodigoDeAcesso(admin, id, "paciente");
    if (!novo.ok || novo.value.para !== "paciente") throw new Error("esperava gerar o código do paciente");
    return novo.value.codigo;
  };

  const gerarDosResponsaveis = async (id: string): Promise<CodigosDosResponsaveis> => {
    const novo = await gerarCodigoDeAcesso(admin, id, "responsaveis");
    if (!novo.ok || novo.value.para !== "responsaveis") throw new Error("esperava gerar o código dos responsáveis");
    return novo.value.codigos;
  };

  const retratoDasSessoes = () => db.session.findMany({ orderBy: { id: "asc" } });

  const geracoesNaAuditoria = () => db.auditLog.findMany({ where: { action: "paciente.gerar_codigo" } });

  it("cadastra o paciente e devolve um código que entra", async () => {
    const { codigo } = await cadastrarComCodigo();

    expect(codigo.code).toMatch(/^\d{6}$/);
    expect(await verifyOtp({ phone: TELEFONE, code: codigo.code, ip: null })).toMatchObject({
      status: "ok",
      patients: [{ firstName: "Maria" }],
    });
  });

  it("registra no cadastro a validade do código, sem o código nem o telefone completo", async () => {
    const { id, codigo } = await cadastrarComCodigo();

    const registros = await db.auditLog.findMany({ where: { entityId: id } });
    expect(registros).toMatchObject([
      { action: "paciente.criar", actorUserId: admin.userId, details: { codigoValidoAte: codigo.expiresAt.toISOString() } },
    ]);
    expect(JSON.stringify(registros)).not.toContain(codigo.code);
    expect(JSON.stringify(registros)).not.toContain(TELEFONE);
  });

  it("registra cada novo código na auditoria, sem o código nem o telefone", async () => {
    const { id } = await cadastrar();

    const novo = await gerarDoPaciente(id);

    const registros = await geracoesNaAuditoria();
    expect(registros).toMatchObject([{ actorUserId: admin.userId, entityType: "Patient", entityId: id }]);
    expect(registros.map((r) => r.details)).toEqual([{ para: "paciente", validoAte: novo.expiresAt.toISOString() }]);
    expect(JSON.stringify(registros)).not.toContain(novo.code);
    expect(JSON.stringify(registros)).not.toMatch(/0001/);
  });

  it("registra o novo código dos responsáveis na auditoria, sem o código nem os telefones", async () => {
    const { id } = await cadastrar(MARIA_COM_FILHAS);

    const novo = compartilhadoDe(await gerarDosResponsaveis(id));

    const registros = await geracoesNaAuditoria();
    expect(registros.map((r) => r.details)).toEqual([
      { para: "responsaveis", validoAte: novo.expiresAt.toISOString(), responsaveis: 2 },
    ]);
    expect(JSON.stringify(registros)).not.toContain(novo.code);
    expect(JSON.stringify(registros)).not.toMatch(/0077|0078/);
  });

  it("gera um novo código e invalida o anterior", async () => {
    const { id, codigo: antigo } = await cadastrarComCodigo();

    const novo = await gerarDoPaciente(id);

    if (antigo.code !== novo.code) {
      expect(await verifyOtp({ phone: TELEFONE, code: antigo.code, ip: null })).toMatchObject({ status: "invalid" });
    }
    expect(await verifyOtp({ phone: TELEFONE, code: novo.code, ip: null })).toMatchObject({ status: "ok" });
  });

  it("gera código que vale para o casal no mesmo celular", async () => {
    await cadastrar();
    const jose = await cadastrar({ name: "José Silva", phone: TELEFONE, responsaveis: [] });

    const codigo = await gerarDoPaciente(jose.id);

    const entrada = await verifyOtp({ phone: TELEFONE, code: codigo.code, ip: null });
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
    it("com 2 responsáveis: um código do paciente e um só para os responsáveis", async () => {
      const { codigos } = await cadastrar(MARIA_COM_FILHAS);
      const paciente = exigir(codigos.paciente);
      const responsaveis = compartilhadoDe(codigos.responsaveis);

      expect(codigos.responsaveis?.separados).toEqual([]);
      expect(paciente.expiresAt).toEqual(responsaveis.expiresAt);
      expect(await entrar(TELEFONE_DA_FILHA, responsaveis.code)).toMatchObject({
        status: "ok",
        patients: [{ firstName: "Maria", acompanha: true }],
      });
      expect(await entrar(TELEFONE_DA_OUTRA_FILHA, responsaveis.code)).toMatchObject({ status: "ok" });
      expect(await entrar(TELEFONE_DA_FILHA, responsaveis.code)).toEqual({ status: "expired" });
      expect(await entrar(TELEFONE, paciente.code)).toMatchObject({
        status: "ok",
        patients: [{ firstName: "Maria", acompanha: false }],
      });
    });

    it("o código dos responsáveis não entra pelo celular do paciente, e vice-versa", async () => {
      const { codigos } = await cadastrar(MARIA_COM_FILHAS);
      const paciente = exigir(codigos.paciente);
      const responsaveis = compartilhadoDe(codigos.responsaveis);

      if (paciente.code !== responsaveis.code) {
        expect(await entrar(TELEFONE, responsaveis.code)).toMatchObject({ status: "invalid" });
        expect(await entrar(TELEFONE_DA_FILHA, paciente.code)).toMatchObject({ status: "invalid" });
      }
      expect(await entrar(TELEFONE, paciente.code)).toMatchObject({ status: "ok" });
      expect(await entrar(TELEFONE_DA_FILHA, responsaveis.code)).toMatchObject({ status: "ok" });
    });

    it("cadastra paciente sem celular próprio quando há responsável", async () => {
      const { id, codigos } = await cadastrar({
        name: "Raimundo Costa",
        phone: null,
        responsaveis: [{ name: "Ana Filha", phone: TELEFONE_DA_FILHA }],
      });

      expect(await db.patient.findUniqueOrThrow({ where: { id } })).toMatchObject({ phone: null });
      expect(codigos).toEqual({ paciente: null, responsaveis: expect.anything() });
    });

    it("responsável com outro cadastro recebe um código só dele, e o compartilhado não entra pelo celular dele", async () => {
      const jose = await cadastrar({ name: "José Silva", phone: OUTRO_TELEFONE, responsaveis: [] });

      const { id, codigos } = await cadastrar({
        ...MARIA_COM_FILHAS,
        responsaveis: [...MARIA_COM_FILHAS.responsaveis, { name: "José Silva", phone: OUTRO_TELEFONE }],
      });

      const compartilhado = compartilhadoDe(codigos.responsaveis);
      const doJose = separadoDe(codigos.responsaveis, "José Silva");
      expect(codigos.responsaveis?.separados).toHaveLength(1);
      if (doJose.code !== compartilhado.code) {
        expect(await entrar(OUTRO_TELEFONE, compartilhado.code)).toMatchObject({ status: "invalid" });
      }
      expect(await entrar(TELEFONE_DA_FILHA, compartilhado.code)).toMatchObject({ status: "ok", patients: [{ id }] });
      expect(await entrar(TELEFONE_DA_OUTRA_FILHA, compartilhado.code)).toMatchObject({ status: "ok", patients: [{ id }] });
      const entradaDoJose = await entrar(OUTRO_TELEFONE, doJose.code);
      expect(entradaDoJose.status === "ok" && entradaDoJose.patients.map((p) => p.id).sort()).toEqual([id, jose.id].sort());
    });

    it("gerar novo código dos responsáveis mantém separado quem tem outro cadastro, com a mesma auditoria", async () => {
      await cadastrar({ name: "José Silva", phone: OUTRO_TELEFONE, responsaveis: [] });
      const { id } = await cadastrar({ ...MARIA, responsaveis: [{ name: "José Silva", phone: OUTRO_TELEFONE }] });

      const codigos = await gerarDosResponsaveis(id);

      expect(codigos.compartilhado).toBeNull();
      const doJose = separadoDe(codigos, "José Silva");
      expect(await entrar(OUTRO_TELEFONE, doJose.code)).toMatchObject({ status: "ok" });
      const registros = await geracoesNaAuditoria();
      expect(registros.map((r) => r.details)).toEqual([
        { para: "responsaveis", validoAte: doJose.expiresAt.toISOString(), responsaveis: 1 },
      ]);
      expect(JSON.stringify(registros)).not.toContain(doJose.code);
      expect(JSON.stringify(registros)).not.toMatch(/0002/);
    });

    it.each([
      ["vira celular de outro paciente", { name: "Ana Filha", phone: TELEFONE_DA_FILHA, responsaveis: [] }],
      ["vira responsável de outro paciente", { name: "Raimundo Costa", phone: null, responsaveis: [{ name: "Ana Filha", phone: TELEFONE_DA_FILHA }] }],
    ] as const)("o código compartilhado deixa de valer no número que %s", async (_caso, outro) => {
      const { codigos } = await cadastrar(MARIA_COM_FILHAS);
      const compartilhado = compartilhadoDe(codigos.responsaveis);

      const depois = await cadastrar({ ...outro, responsaveis: [...outro.responsaveis] });

      const novoDaFilha = depois.codigos.paciente ?? separadoDe(depois.codigos.responsaveis, "Ana Filha");
      if (novoDaFilha.code !== compartilhado.code) {
        expect(await entrar(TELEFONE_DA_FILHA, compartilhado.code)).toMatchObject({ status: "invalid" });
      }
      expect(await entrar(TELEFONE_DA_OUTRA_FILHA, compartilhado.code)).toMatchObject({ status: "ok" });
    });

    it("trocar o celular de um paciente para o número de um responsável derruba o código pendente nele", async () => {
      const { codigos } = await cadastrar(MARIA_COM_FILHAS);
      const compartilhado = compartilhadoDe(codigos.responsaveis);
      const jose = await cadastrar({ name: "José Silva", phone: OUTRO_TELEFONE, responsaveis: [] });

      await atualizarPaciente(admin, jose.id, { name: "José Silva", phone: TELEFONE_DA_FILHA });

      expect(await entrar(TELEFONE_DA_FILHA, compartilhado.code)).toEqual({ status: "expired" });
      expect(await entrar(TELEFONE_DA_OUTRA_FILHA, compartilhado.code)).toMatchObject({ status: "ok" });
    });

    it("cadastra paciente sem responsáveis só com o código do paciente", async () => {
      const { codigos } = await cadastrar();

      expect(codigos).toEqual({ paciente: expect.anything(), responsaveis: null });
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

    it("gerar novo código dos responsáveis invalida o anterior de quem não entrou e não mexe nas sessões", async () => {
      const { id, codigos } = await cadastrar(MARIA_COM_FILHAS);
      const antigo = compartilhadoDe(codigos.responsaveis);
      expect(await entrar(TELEFONE_DA_FILHA, antigo.code)).toMatchObject({ status: "ok" });
      await createPatientSession(id, TELEFONE_DA_FILHA);
      const antes = await retratoDasSessoes();

      const novo = compartilhadoDe(await gerarDosResponsaveis(id));

      if (antigo.code !== novo.code) {
        expect(await entrar(TELEFONE_DA_OUTRA_FILHA, antigo.code)).toMatchObject({ status: "invalid" });
      }
      expect(await entrar(TELEFONE_DA_OUTRA_FILHA, novo.code)).toMatchObject({ status: "ok" });
      expect(await entrar(TELEFONE_DA_FILHA, novo.code)).toMatchObject({ status: "ok" });
      expect(await retratoDasSessoes()).toEqual(antes);
      expect(await clinicCodeStatus(TELEFONE)).not.toBeNull();
    });

    it("recusa 'responsaveis' para paciente sem responsáveis", async () => {
      const { id } = await cadastrar();

      expect(await gerarCodigoDeAcesso(admin, id, "responsaveis")).toEqual({ ok: false, error: "nao_encontrado" });
      expect(await db.otpChallenge.count()).toBe(1);
      expect(await geracoesNaAuditoria()).toHaveLength(0);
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

    expect(await atualizarPaciente(admin, id, { name: "Maria D. Souza", phone: TELEFONE })).toEqual({
      ok: true,
      value: { numeroNovo: false },
    });

    expect(await clinicCodeStatus(TELEFONE)).not.toBeNull();
  });

  it.each([
    ["para um número novo", OUTRO_TELEFONE, true],
    ["para nenhum número", null, false],
  ] as const)("avisa quando o celular muda %s", async (_caso, phone, numeroNovo) => {
    const { id } = await cadastrar({ ...MARIA, responsaveis: [{ name: "Ana Filha", phone: TELEFONE_DA_FILHA }] });

    expect(await atualizarPaciente(admin, id, { name: MARIA.name, phone })).toEqual({ ok: true, value: { numeroNovo } });
  });
});
