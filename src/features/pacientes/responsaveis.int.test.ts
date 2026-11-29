import { beforeEach, describe, expect, it } from "vitest";
import type { Ator } from "@/features/agenda/consultas";
import { clinicCodeStatus, verifyOtp } from "@/features/auth/otp";
import { createPatientSession, resolveSession } from "@/features/auth/sessao";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, criarPaciente, resetDb } from "@/test/db";
import {
  adicionarResponsavel,
  atualizarResponsavel,
  encerrarSessoesDoResponsavel,
  removerResponsavel,
  type CodigosDosResponsaveis,
} from "./responsaveis";

const AGORA = new Date("2026-11-20T15:00:00Z");
const DA_MAE = "+5562900000001";
const DO_TIO = "+5562900000002";
const DA_FILHA = "+5562900000077";
const DA_OUTRA_FILHA = "+5562900000078";
const DO_NETO = "+5562900000079";
const NOVO_DA_FILHA = "+5562900000066";

function compartilhadoDe(codigos: CodigosDosResponsaveis | null) {
  if (!codigos?.compartilhado) throw new Error("esperava o código compartilhado");
  return codigos.compartilhado;
}

describe("responsáveis", () => {
  let admin: Ator;
  let mae: string;
  let tio: string;

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    admin = { userId: (await criarAdmin()).id, role: "ADMIN" };
    mae = (await criarPaciente("Antônia Pereira", DA_MAE)).id;
    tio = (await criarPaciente("Raimundo Costa", DO_TIO)).id;
  });

  async function adicionar(patientId: string, phone = DA_FILHA, name = "Ana Filha") {
    const resultado = await adicionarResponsavel(admin, patientId, { name, phone }, AGORA);
    if (!resultado.ok) throw new Error(`esperava adicionar: ${resultado.error}`);
    return resultado.value;
  }

  const entrar = (phone: string, code: string) => verifyOtp({ phone, code, ip: null }, { agora: AGORA });

  const retratoDasSessoes = () => db.session.findMany({ orderBy: { id: "asc" } });

  const inscrever = (patientId: string, viaPhone: string, aparelho: string) =>
    db.pushSubscription.create({
      data: { patientId, endpoint: `https://fcm.googleapis.com/x/${aparelho}`, p256dh: "p", auth: "a", viaPhone },
    });

  describe("adicionar", () => {
    it("adicionar gera um código novo para todos os responsáveis", async () => {
      const antigo = compartilhadoDe((await adicionar(mae)).codigos);

      const codigo = compartilhadoDe((await adicionar(mae, DA_OUTRA_FILHA, "Bia Filha")).codigos);

      if (antigo.code !== codigo.code) {
        expect(await entrar(DA_FILHA, antigo.code)).toMatchObject({ status: "invalid" });
      }
      expect(await entrar(DA_FILHA, codigo.code)).toMatchObject({ status: "ok", patients: [{ id: mae, acompanha: true }] });
      expect(await entrar(DA_OUTRA_FILHA, codigo.code)).toMatchObject({ status: "ok", patients: [{ id: mae, acompanha: true }] });
      const auditoria = await db.auditLog.findMany({ where: { action: "paciente.responsavel.adicionar" } });
      expect(JSON.stringify(auditoria)).not.toMatch(/0077|0078|\*{4}/);
    });

    it("quem acompanha outro paciente recebe um código só dele, e o compartilhado não entra pelo celular dele", async () => {
      await adicionar(tio);
      await adicionar(mae, DA_OUTRA_FILHA, "Bia Filha");

      const { codigos } = await adicionar(mae, DA_FILHA, "Ana Filha");

      const compartilhado = compartilhadoDe(codigos);
      expect(codigos.separados).toMatchObject([{ nome: "Ana Filha" }]);
      const [daFilha] = codigos.separados;
      if (!daFilha) throw new Error("esperava o código da Ana");
      if (daFilha.codigo.code !== compartilhado.code) {
        expect(await entrar(DA_FILHA, compartilhado.code)).toMatchObject({ status: "invalid" });
      }
      expect(await entrar(DA_OUTRA_FILHA, compartilhado.code)).toMatchObject({ status: "ok", patients: [{ id: mae }] });
      const daAna = await entrar(DA_FILHA, daFilha.codigo.code);
      expect(daAna.status === "ok" && daAna.patients.map((p) => p.id).sort()).toEqual([mae, tio].sort());
    });

    it("dar outro vínculo ao número derruba o código compartilhado nele", async () => {
      await adicionar(mae);
      const compartilhado = compartilhadoDe((await adicionar(mae, DA_OUTRA_FILHA, "Bia Filha")).codigos);

      const { codigos } = await adicionar(tio, DA_FILHA, "Ana Filha");

      const [daFilha] = codigos.separados;
      if (!daFilha) throw new Error("esperava o código só da Ana");
      expect(codigos.compartilhado).toBeNull();
      if (daFilha.codigo.code !== compartilhado.code) {
        expect(await entrar(DA_FILHA, compartilhado.code)).toMatchObject({ status: "invalid" });
      }
      expect(await entrar(DA_OUTRA_FILHA, compartilhado.code)).toMatchObject({ status: "ok", patients: [{ id: mae }] });
    });

    it("adicionar não desconecta quem já entrou", async () => {
      await adicionar(mae);
      await createPatientSession(mae, DA_FILHA, AGORA);
      const antes = await retratoDasSessoes();

      await adicionar(mae, DA_OUTRA_FILHA, "Bia Filha");

      expect(await retratoDasSessoes()).toEqual(antes);
    });

    it("aceita até 3 responsáveis", async () => {
      for (const n of ["1", "2", "3"]) await adicionar(mae, `+556290000005${n}`, `R${n}`);

      expect(await adicionarResponsavel(admin, mae, { name: "R4", phone: DA_FILHA })).toEqual({
        ok: false,
        error: "limite",
      });
    });

    it("recusa o celular do próprio paciente e o responsável repetido", async () => {
      await adicionar(mae);

      expect(await adicionarResponsavel(admin, mae, { name: "Ela mesma", phone: DA_MAE })).toEqual({
        ok: false,
        error: "mesmo_numero_do_paciente",
      });
      expect(await adicionarResponsavel(admin, mae, { name: "Ana", phone: DA_FILHA })).toEqual({
        ok: false,
        error: "ja_cadastrado",
      });
    });
  });

  describe("remover", () => {
    it("remover não gera código novo", async () => {
      await adicionar(mae);
      const { guardianId, codigos } = await adicionar(mae, DA_OUTRA_FILHA, "Bia Filha");
      const codigo = compartilhadoDe(codigos);
      const desafios = await db.otpChallenge.count();

      await removerResponsavel(admin, mae, guardianId, AGORA);

      expect(await db.otpChallenge.count()).toBe(desafios);
      expect(await entrar(DA_FILHA, codigo.code)).toMatchObject({ status: "ok" });
    });

    it("vendo A, removido de A: a sessão passa para B e o código pendente continua", async () => {
      const { guardianId } = await adicionar(mae);
      await adicionar(tio);
      const { token } = await createPatientSession(mae, DA_FILHA, AGORA);

      expect(await removerResponsavel(admin, mae, guardianId, AGORA)).toEqual({ ok: true, value: undefined });

      expect(await resolveSession(token, AGORA)).toMatchObject({ patientId: tio, verifiedPhone: DA_FILHA });
      expect(await clinicCodeStatus(DA_FILHA, AGORA)).not.toBeNull();
    });

    it("removido do único paciente: sessão apagada e código invalidado", async () => {
      const { guardianId } = await adicionar(mae);
      const { token } = await createPatientSession(mae, DA_FILHA, AGORA);

      await removerResponsavel(admin, mae, guardianId, AGORA);

      expect(await resolveSession(token, AGORA)).toBeNull();
      expect(await clinicCodeStatus(DA_FILHA, AGORA)).toBeNull();
    });

    it("deixa de receber os avisos de A e continua recebendo os de B", async () => {
      const { guardianId } = await adicionar(mae);
      await adicionar(tio);
      await inscrever(mae, DA_FILHA, "filha");
      await inscrever(tio, DA_FILHA, "filha");
      await inscrever(mae, DA_MAE, "mae");

      await removerResponsavel(admin, mae, guardianId, AGORA);

      const inscricoes = await db.pushSubscription.findMany({ select: { patientId: true, viaPhone: true } });
      expect(inscricoes).toHaveLength(2);
      expect(inscricoes).toEqual(
        expect.arrayContaining([
          { patientId: tio, viaPhone: DA_FILHA },
          { patientId: mae, viaPhone: DA_MAE },
        ]),
      );
    });

    it("recusa tirar o último contato de quem não tem celular próprio", async () => {
      const { guardianId } = await adicionar(mae);
      await db.patient.update({ where: { id: mae }, data: { phone: null } });

      expect(await removerResponsavel(admin, mae, guardianId, AGORA)).toEqual({ ok: false, error: "sem_contato" });
      expect(await db.patientGuardian.count()).toBe(1);
    });
  });

  it("trocar o celular do responsável: o antigo perde o acesso, os três recebem o mesmo código e quem entrou continua", async () => {
    const { guardianId } = await adicionar(mae);
    await adicionar(mae, DA_OUTRA_FILHA, "Bia Filha");
    await adicionar(mae, DO_NETO, "Caio Neto");
    const doNumeroAntigo = await createPatientSession(mae, DA_FILHA, AGORA);
    const daOutraFilha = await createPatientSession(mae, DA_OUTRA_FILHA, AGORA);
    const doNeto = await createPatientSession(mae, DO_NETO, AGORA);

    const resultado = await atualizarResponsavel(admin, mae, guardianId, { name: "Ana Filha", phone: NOVO_DA_FILHA }, AGORA);
    const codigo = compartilhadoDe(resultado.ok ? resultado.value.codigos : null);

    expect(await resolveSession(doNumeroAntigo.token, AGORA)).toBeNull();
    expect(await clinicCodeStatus(DA_FILHA, AGORA)).toBeNull();
    for (const phone of [NOVO_DA_FILHA, DA_OUTRA_FILHA, DO_NETO]) {
      expect(await entrar(phone, codigo.code)).toMatchObject({ status: "ok", patients: [{ id: mae, acompanha: true }] });
    }
    expect(await resolveSession(daOutraFilha.token, AGORA)).toMatchObject({ patientId: mae, verifiedPhone: DA_OUTRA_FILHA });
    expect(await resolveSession(doNeto.token, AGORA)).toMatchObject({ patientId: mae, verifiedPhone: DO_NETO });
  });

  it("trocar o celular do responsável para um número que acompanha outro paciente dá a ele um código só dele", async () => {
    await adicionar(tio, NOVO_DA_FILHA, "Ana Filha");
    const { guardianId } = await adicionar(mae);
    await adicionar(mae, DA_OUTRA_FILHA, "Bia Filha");

    const resultado = await atualizarResponsavel(admin, mae, guardianId, { name: "Ana Filha", phone: NOVO_DA_FILHA }, AGORA);
    const codigos = resultado.ok ? resultado.value.codigos : null;

    const compartilhado = compartilhadoDe(codigos);
    const [daFilha] = codigos?.separados ?? [];
    if (!daFilha) throw new Error("esperava o código só da Ana");
    if (daFilha.codigo.code !== compartilhado.code) {
      expect(await entrar(NOVO_DA_FILHA, compartilhado.code)).toMatchObject({ status: "invalid" });
    }
    expect(await entrar(DA_OUTRA_FILHA, compartilhado.code)).toMatchObject({ status: "ok" });
    expect(await entrar(NOVO_DA_FILHA, daFilha.codigo.code)).toMatchObject({ status: "ok" });
  });

  it("encerrar sessões do responsável derruba o número em todos os pacientes, e o vínculo fica", async () => {
    const { guardianId } = await adicionar(mae);
    await adicionar(tio);
    await createPatientSession(mae, DA_FILHA, AGORA);
    await createPatientSession(tio, DA_FILHA, AGORA);
    const daMae = await createPatientSession(mae, DA_MAE, AGORA);
    await inscrever(mae, DA_FILHA, "filha");
    await inscrever(tio, DA_FILHA, "filha");

    expect(await encerrarSessoesDoResponsavel(admin, mae, guardianId)).toEqual({
      ok: true,
      value: { sessoes: 2, aparelhos: 2 },
    });

    expect(await resolveSession(daMae.token, AGORA)).not.toBeNull();
    expect(await db.pushSubscription.count()).toBe(0);
    expect(await db.patientGuardian.count()).toBe(2);
    expect(await db.auditLog.count({ where: { action: "paciente.responsavel.encerrar_sessoes" } })).toBe(1);
  });
});
