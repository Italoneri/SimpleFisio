import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { somarMinutos } from "@/lib/datas";
import { criarConfiguracoes, criarPaciente, resetDb } from "@/test/db";
import { loginStaff } from "./loginEquipe";
import { hashPassword } from "./senha";
import {
  createPatientSession,
  createStaffSession,
  destroySession,
  readPendingPhone,
  resolveSession,
  signPendingPhone,
  switchPatient,
} from "./sessao";

const TELEFONE = "+5562900000001";
const AGORA = new Date("2026-11-20T15:00:00Z");
const DIA_EM_MIN = 24 * 60;
const IP = "203.0.113.7";

async function criarUsuario(dados: { active?: boolean } = {}) {
  return db.user.create({
    data: {
      name: "Ana Souza",
      email: "ana@teste.local",
      passwordHash: await hashPassword("senha-correta-123"),
      role: "ADMIN",
      active: dados.active ?? true,
    },
  });
}

describe("sessão", () => {
  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
  });

  describe("paciente", () => {
    it("resolve o token para o paciente e o telefone confirmado", async () => {
      const paciente = await criarPaciente("Maria", TELEFONE);
      const { token } = await createPatientSession(paciente.id, TELEFONE, AGORA);

      expect(await resolveSession(token, AGORA)).toMatchObject({
        kind: "PATIENT",
        patientId: paciente.id,
        verifiedPhone: TELEFONE,
      });
    });

    it("guarda no banco só o hash do token", async () => {
      const paciente = await criarPaciente("Maria", TELEFONE);
      const { token } = await createPatientSession(paciente.id, TELEFONE, AGORA);

      const sessao = await db.session.findFirstOrThrow();
      expect(sessao.tokenHash).not.toBe(token);
      expect(sessao.tokenHash).toHaveLength(64);
    });

    it("dura 180 dias sem abrir o aplicativo, por padrão", async () => {
      const paciente = await criarPaciente("Maria", TELEFONE);
      const { token, expiresAt } = await createPatientSession(paciente.id, TELEFONE, AGORA);

      expect(expiresAt).toEqual(somarMinutos(AGORA, 180 * DIA_EM_MIN));
      expect(await resolveSession(token, somarMinutos(AGORA, 180 * DIA_EM_MIN + 1))).toBeNull();
    });

    it("grava o cookie do paciente com validade longa e fixa de 400 dias", async () => {
      const paciente = await criarPaciente("Maria", TELEFONE);

      const { cookieExpiresAt } = await createPatientSession(paciente.id, TELEFONE, AGORA);

      expect(cookieExpiresAt).toEqual(somarMinutos(AGORA, 400 * DIA_EM_MIN));
    });

    describe("renovação a cada uso", () => {
      beforeEach(async () => {
        await db.clinicSettings.update({ where: { id: "clinica" }, data: { patientSessionDays: 3 } });
      });

      const sessaoNoBanco = () => db.session.findFirstOrThrow({ select: { lastSeenAt: true, expiresAt: true } });

      it("renova o prazo quando a última visita passou de 24 horas", async () => {
        const paciente = await criarPaciente("Maria", TELEFONE);
        const { token } = await createPatientSession(paciente.id, TELEFONE, AGORA);
        const visita = somarMinutos(AGORA, 2 * DIA_EM_MIN);

        expect(await resolveSession(token, visita)).not.toBeNull();

        expect(await sessaoNoBanco()).toEqual({ lastSeenAt: visita, expiresAt: somarMinutos(visita, 3 * DIA_EM_MIN) });
        expect(await resolveSession(token, somarMinutos(AGORA, 4 * DIA_EM_MIN))).not.toBeNull();
      });

      it("não grava nada dentro de 24 horas", async () => {
        const paciente = await criarPaciente("Maria", TELEFONE);
        const { token } = await createPatientSession(paciente.id, TELEFONE, AGORA);
        const antes = await sessaoNoBanco();

        await resolveSession(token, somarMinutos(AGORA, DIA_EM_MIN - 1));

        expect(await sessaoNoBanco()).toEqual(antes);
      });

      it("vence depois de N dias sem abrir o aplicativo", async () => {
        const paciente = await criarPaciente("Maria", TELEFONE);
        const { token } = await createPatientSession(paciente.id, TELEFONE, AGORA);

        expect(await resolveSession(token, somarMinutos(AGORA, 3 * DIA_EM_MIN + 1))).toBeNull();
      });
    });

    it.each([
      ["anonimizado", { anonymizedAt: AGORA, name: null, phone: null }],
      ["inativo", { active: false }],
    ])("recusa a sessão viva de paciente %s", async (_caso, mudanca) => {
      const paciente = await criarPaciente("Maria", TELEFONE);
      const { token } = await createPatientSession(paciente.id, TELEFONE, AGORA);
      await db.patient.update({ where: { id: paciente.id }, data: mudanca });

      expect(await resolveSession(token, AGORA)).toBeNull();
    });

    it("encerra uma sessão ao sair", async () => {
      const paciente = await criarPaciente("Maria", TELEFONE);
      const { token } = await createPatientSession(paciente.id, TELEFONE, AGORA);
      const sessao = await resolveSession(token, AGORA);
      if (!sessao) throw new Error("sessão deveria existir");

      await destroySession(sessao.sessionId);

      expect(await resolveSession(token, AGORA)).toBeNull();
    });

    it.each([undefined, "", "token-que-nao-existe"])("devolve nulo para o token %j", async (token) => {
      expect(await resolveSession(token, AGORA)).toBeNull();
    });
  });

  describe("trocar de pessoa", () => {
    it("troca para outro paciente do mesmo telefone", async () => {
      const maria = await criarPaciente("Maria", TELEFONE);
      const jose = await criarPaciente("José", TELEFONE);
      const { token } = await createPatientSession(maria.id, TELEFONE, AGORA);
      const sessao = await resolveSession(token, AGORA);
      if (sessao?.kind !== "PATIENT") throw new Error("sessão de paciente esperada");

      expect(await switchPatient(sessao, jose.id)).toEqual({ ok: true, value: undefined });
      expect(await resolveSession(token, AGORA)).toMatchObject({ patientId: jose.id });
    });

    it("recusa trocar para paciente de outro telefone", async () => {
      const maria = await criarPaciente("Maria", TELEFONE);
      const outra = await criarPaciente("Antônia", "+5562900000002");
      const { token } = await createPatientSession(maria.id, TELEFONE, AGORA);
      const sessao = await resolveSession(token, AGORA);
      if (sessao?.kind !== "PATIENT") throw new Error("sessão de paciente esperada");

      expect(await switchPatient(sessao, outra.id)).toEqual({ ok: false, error: "forbidden" });
      expect(await resolveSession(token, AGORA)).toMatchObject({ patientId: maria.id });
    });

    it("troca para quem o número acompanha como responsável", async () => {
      const filha = await criarPaciente("Ana Filha", TELEFONE);
      const mae = await criarPaciente("Antônia", "+5562900000002");
      await db.patientGuardian.create({ data: { patientId: mae.id, name: "Ana Filha", phone: TELEFONE } });
      const { token } = await createPatientSession(filha.id, TELEFONE, AGORA);
      const sessao = await resolveSession(token, AGORA);
      if (sessao?.kind !== "PATIENT") throw new Error("sessão de paciente esperada");

      expect(await switchPatient(sessao, mae.id)).toEqual({ ok: true, value: undefined });
      expect(await resolveSession(token, AGORA)).toMatchObject({ patientId: mae.id, verifiedPhone: TELEFONE });
    });
  });

  describe("equipe", () => {
    it("resolve o token para o usuário e o perfil, por 8 horas", async () => {
      const usuario = await criarUsuario();
      const { token, cookieExpiresAt } = await createStaffSession(usuario.id, AGORA);

      expect(await resolveSession(token, AGORA)).toMatchObject({
        kind: "STAFF",
        userId: usuario.id,
        role: "ADMIN",
      });
      expect(cookieExpiresAt).toEqual(somarMinutos(AGORA, 8 * 60));
      // Usar o painel não estende o prazo da equipe.
      expect(await resolveSession(token, somarMinutos(AGORA, 7 * 60))).not.toBeNull();
      expect(await resolveSession(token, somarMinutos(AGORA, 8 * 60 + 1))).toBeNull();
    });

    it("recusa a sessão de usuário desativado", async () => {
      const usuario = await criarUsuario();
      const { token } = await createStaffSession(usuario.id, AGORA);
      await db.user.update({ where: { id: usuario.id }, data: { active: false } });

      expect(await resolveSession(token, AGORA)).toBeNull();
    });
  });

  describe("telefone pendente de escolha", () => {
    it("lê de volta o telefone assinado", () => {
      expect(readPendingPhone(signPendingPhone(TELEFONE, AGORA), AGORA)).toBe(TELEFONE);
    });

    it("recusa depois de 10 minutos", () => {
      expect(readPendingPhone(signPendingPhone(TELEFONE, AGORA), somarMinutos(AGORA, 11))).toBeNull();
    });

    it("recusa valor adulterado", () => {
      const assinado = signPendingPhone(TELEFONE, AGORA);
      const adulterado = assinado.replace("+5562900000001", "+5562900000002");

      expect(readPendingPhone(adulterado, AGORA)).toBeNull();
      expect(readPendingPhone("lixo", AGORA)).toBeNull();
      expect(readPendingPhone(undefined, AGORA)).toBeNull();
    });
  });
});

describe("loginStaff", () => {
  beforeEach(resetDb);

  const entrar = (email: string, password: string, agora = AGORA) =>
    loginStaff({ email, password, ip: IP }, agora);

  it("aceita e-mail e senha corretos, ignorando maiúsculas no e-mail", async () => {
    const usuario = await criarUsuario();

    expect(await entrar("ANA@teste.local", "senha-correta-123")).toEqual({
      ok: true,
      value: { userId: usuario.id },
    });
  });

  it("devolve o mesmo erro para senha errada e para e-mail inexistente", async () => {
    await criarUsuario();

    const senhaErrada = await entrar("ana@teste.local", "errada");
    const emailInexistente = await entrar("ninguem@teste.local", "senha-correta-123");

    expect(senhaErrada).toEqual({ ok: false, error: "invalid" });
    expect(emailInexistente).toEqual(senhaErrada);
  });

  it("não deixa usuário desativado entrar", async () => {
    await criarUsuario({ active: false });

    expect(await entrar("ana@teste.local", "senha-correta-123")).toEqual({ ok: false, error: "invalid" });
  });

  it("sem IP conhecido, limita só por e-mail", async () => {
    await criarUsuario();
    for (let i = 0; i < 25; i += 1) {
      await loginStaff({ email: `outro${i}@teste.local`, password: "x", ip: null }, AGORA);
    }

    expect(await loginStaff({ email: "ana@teste.local", password: "senha-correta-123", ip: null }, AGORA)).toMatchObject({ ok: true });
  });

  it("bloqueia a 6ª tentativa em 15 minutos, mesmo com a senha certa", async () => {
    await criarUsuario();
    for (let i = 0; i < 5; i += 1) await entrar("ana@teste.local", "errada");

    expect(await entrar("ana@teste.local", "senha-correta-123")).toEqual({
      ok: false,
      error: "rate_limited",
    });
  });
});
