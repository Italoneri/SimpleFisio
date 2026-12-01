import { beforeEach, describe, expect, it } from "vitest";
import { createPatientSession } from "@/features/auth/sessao";
import { verifyPassword } from "@/features/auth/senha";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, resetDb } from "@/test/db";
import type { Ator } from "./agenda/consultas";
import { atualizarClinica } from "./configuracoes/atualizar";
import { atualizarUsuario, criarUsuario, redefinirSenha } from "./equipe/cadastro";
import { atualizarPaciente, criarPaciente, listarPacientes } from "./pacientes/cadastro";

const TELEFONE = "+5562900000001";

describe("cadastros", () => {
  let admin: Ator;

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    admin = { userId: (await criarAdmin()).id, role: "ADMIN" };
  });

  describe("pacientes", () => {
    it("cadastra só nome e telefone, e audita com o telefone mascarado", async () => {
      const resultado = await criarPaciente(admin, { name: "Maria das Dores", phone: TELEFONE, responsaveis: [] });

      expect(resultado).toMatchObject({ ok: true });
      const paciente = await db.patient.findFirstOrThrow();
      expect(paciente).toMatchObject({ name: "Maria das Dores", phone: TELEFONE, active: true });
      const auditoria = await db.auditLog.findFirstOrThrow({ where: { action: "paciente.criar" } });
      expect(auditoria).toMatchObject({ actorUserId: admin.userId, entityId: paciente.id });
      expect(JSON.stringify(auditoria.details)).not.toContain("62900000001");
      expect(JSON.stringify(auditoria.details)).toContain("(62) 9****-0001");
    });

    it("aceita dois pacientes no mesmo telefone", async () => {
      await criarPaciente(admin, { name: "Maria", phone: TELEFONE, responsaveis: [] });

      expect(await criarPaciente(admin, { name: "José", phone: TELEFONE, responsaveis: [] })).toMatchObject({ ok: true });
    });

    it("encerra as sessões quando o telefone muda", async () => {
      const criado = await criarPaciente(admin, { name: "Maria", phone: TELEFONE, responsaveis: [] });
      if (!criado.ok) throw new Error("paciente deveria existir");
      await createPatientSession(criado.value.id, TELEFONE);

      await atualizarPaciente(admin, criado.value.id, { name: "Maria", phone: "+5562900000002" });

      expect(await db.session.count()).toBe(0);
    });

    it("mantém as sessões quando só o nome muda", async () => {
      const criado = await criarPaciente(admin, { name: "Maria", phone: TELEFONE, responsaveis: [] });
      if (!criado.ok) throw new Error("paciente deveria existir");
      await createPatientSession(criado.value.id, TELEFONE);

      await atualizarPaciente(admin, criado.value.id, { name: "Maria Silva", phone: TELEFONE });

      expect(await db.session.count()).toBe(1);
      expect((await db.patient.findFirstOrThrow()).name).toBe("Maria Silva");
    });

    it("lista em páginas de 20, com busca por nome, sem os anonimizados", async () => {
      await db.patient.createMany({
        data: Array.from({ length: 25 }, (_, i) => ({
          name: `Paciente ${String(i).padStart(2, "0")}`,
          phone: TELEFONE,
        })),
      });
      await db.patient.create({ data: { name: null, phone: null, anonymizedAt: new Date() } });

      const primeira = await listarPacientes({ pagina: 1 });
      const busca = await listarPacientes({ pagina: 1, busca: "paciente 07" });

      expect(primeira.itens).toHaveLength(20);
      expect(primeira.total).toBe(25);
      expect((await listarPacientes({ pagina: 2 })).itens).toHaveLength(5);
      expect(busca.itens.map((p) => p.name)).toEqual(["Paciente 07"]);
    });
  });

  describe("equipe", () => {
    const NOVA = { name: "Carla Dias", email: "Carla@Teste.Local", password: "senha-inicial-123" };

    it("cria a conta com a senha em hash e o e-mail em minúsculas", async () => {
      const resultado = await criarUsuario(admin, NOVA);

      expect(resultado).toMatchObject({ ok: true });
      const usuario = await db.user.findUniqueOrThrow({ where: { email: "carla@teste.local" } });
      expect(usuario.passwordHash).not.toContain("senha-inicial-123");
      expect(await verifyPassword(usuario.passwordHash, "senha-inicial-123")).toBe(true);
      expect(usuario.role).toBe("ADMIN");
      expect(await db.auditLog.count({ where: { action: "usuario.criar" } })).toBe(1);
    });

    it("avisa quando o e-mail já tem conta", async () => {
      await criarUsuario(admin, NOVA);

      expect(await criarUsuario(admin, NOVA)).toEqual({ ok: false, error: "email_em_uso" });
    });

    it("não deixa a recepção desativar a própria conta", async () => {
      const eu = await db.user.findUniqueOrThrow({ where: { id: admin.userId } });

      expect(await atualizarUsuario(admin, admin.userId, { name: eu.name, email: eu.email, active: false })).toEqual({
        ok: false,
        error: "propria_conta",
      });
    });

    it("edita nome e e-mail, e recusa o e-mail de outra conta", async () => {
      const criado = await criarUsuario(admin, NOVA);
      if (!criado.ok) throw new Error("usuário deveria existir");
      const eu = await db.user.findUniqueOrThrow({ where: { id: admin.userId } });

      expect(
        await atualizarUsuario(admin, criado.value.id, { name: "Carla Souza", email: "carla.souza@teste.local", active: true }),
      ).toEqual({ ok: true, value: undefined });
      expect(await db.user.findUniqueOrThrow({ where: { id: criado.value.id } })).toMatchObject({
        name: "Carla Souza",
        email: "carla.souza@teste.local",
      });
      expect(await atualizarUsuario(admin, criado.value.id, { name: "Carla", email: eu.email, active: true })).toEqual({
        ok: false,
        error: "email_em_uso",
      });
    });

    it("desativar uma conta encerra as sessões dela", async () => {
      const criado = await criarUsuario(admin, NOVA);
      if (!criado.ok) throw new Error("usuário deveria existir");
      await db.session.create({
        data: { tokenHash: "x", kind: "STAFF", userId: criado.value.id, expiresAt: new Date(Date.now() + 60_000) },
      });

      await atualizarUsuario(admin, criado.value.id, { name: NOVA.name, email: NOVA.email, active: false });

      expect(await db.session.count()).toBe(0);
    });

    it("redefinir a senha troca o hash e encerra as sessões", async () => {
      const criado = await criarUsuario(admin, NOVA);
      if (!criado.ok) throw new Error("usuário deveria existir");
      await db.session.create({
        data: { tokenHash: "y", kind: "STAFF", userId: criado.value.id, expiresAt: new Date(Date.now() + 60_000) },
      });

      await redefinirSenha(admin, criado.value.id, "outra-senha-456");

      const usuario = await db.user.findUniqueOrThrow({ where: { id: criado.value.id } });
      expect(await verifyPassword(usuario.passwordHash, "outra-senha-456")).toBe(true);
      expect(await db.session.count()).toBe(0);
    });
  });

  describe("configurações", () => {
    const DADOS = {
      clinicName: "Clínica-Escola",
      officialPhone: "+5562900000088",
      officialWhatsapp: "+5562900000077",
      whatsappGreeting: "Olá!",
      reminderOffsetsMinutes: [2880, 60],
      patientSessionDays: 30,
      defaultDurationMinutes: 40,
      receptionDirections: "Bloco B, térreo.",
      mapsUrl: "https://maps.app.goo.gl/AbC123xyz",
    };

    it("atualiza as configurações e audita", async () => {
      expect(await atualizarClinica(admin, DADOS)).toEqual({ ok: true, value: undefined });
      expect(await db.clinicSettings.findUniqueOrThrow({ where: { id: "clinica" } })).toMatchObject(DADOS);
      expect(await db.auditLog.count({ where: { action: "configuracoes.atualizar" } })).toBe(1);
    });

    it("aceita a clínica sem WhatsApp, sem orientação de chegada e sem mapa", async () => {
      const semWhatsapp = { ...DADOS, officialWhatsapp: null, whatsappGreeting: null, receptionDirections: null, mapsUrl: null };

      expect(await atualizarClinica(admin, semWhatsapp)).toEqual({ ok: true, value: undefined });
      expect(await db.clinicSettings.findUniqueOrThrow({ where: { id: "clinica" } })).toMatchObject(semWhatsapp);
    });
  });
});
