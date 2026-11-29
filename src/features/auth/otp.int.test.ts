import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { somarMinutos } from "@/lib/datas";
import { criarConfiguracoes, criarPaciente, resetDb } from "@/test/db";
import { createPatientSession } from "./sessao";
import { clinicCodeStatus, issueClinicCode, issueSharedClinicCode, verifyOtp } from "./otp";

const TELEFONE = "+5562900000001";
const OUTRO_TELEFONE = "+5562900000002";
const DESCONHECIDO = "+5562900000555";
const IP = "203.0.113.7";
const AGORA = new Date("2026-11-20T15:00:00Z");
const CODIGO = "246810";
const DIA_EM_MINUTOS = 24 * 60;
const JANELA_DO_IP_MIN = 15;

const emitir = (phone = TELEFONE, agora = AGORA, codigo = CODIGO) =>
  db.$transaction((tx) => issueClinicCode(tx, { phone, agora, gerarCodigo: () => codigo }));

const conferir = (code: string, opcoes: { phone?: string; agora?: Date; ip?: string | null } = {}) =>
  verifyOtp(
    { phone: opcoes.phone ?? TELEFONE, code, ip: opcoes.ip === undefined ? IP : opcoes.ip },
    { agora: opcoes.agora ?? AGORA },
  );

const telefoneNumero = (i: number): string => `+55629000010${String(i).padStart(2, "0")}`;

describe("código da clínica", () => {
  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    await criarPaciente("Maria das Dores", TELEFONE);
  });

  it("aceita o código certo e devolve o paciente do número", async () => {
    await emitir();

    expect(await conferir(CODIGO)).toMatchObject({ status: "ok", patients: [{ firstName: "Maria" }] });
  });

  it("devolve os dois pacientes quando o celular é compartilhado", async () => {
    await criarPaciente("José Silva", TELEFONE);
    await emitir();

    const resultado = await conferir(CODIGO);

    expect(resultado.status === "ok" && resultado.patients.map((p) => p.firstName).sort()).toEqual([
      "José",
      "Maria",
    ]);
  });

  it("não inclui paciente inativo ou anonimizado", async () => {
    await db.patient.create({ data: { name: "Inativa", phone: TELEFONE, active: false } });
    await emitir();

    const resultado = await conferir(CODIGO);

    expect(resultado.status === "ok" && resultado.patients).toHaveLength(1);
  });

  it("aceita o código dentro de 24 horas", async () => {
    await emitir();

    expect(await conferir(CODIGO, { agora: somarMinutos(AGORA, DIA_EM_MINUTOS - 1) })).toMatchObject({
      status: "ok",
    });
  });

  it("recusa o código ao completar 24 horas", async () => {
    await emitir();

    expect(await conferir(CODIGO, { agora: somarMinutos(AGORA, DIA_EM_MINUTOS) })).toEqual({
      status: "expired",
    });
  });

  it("recusa o código errado e diz quantas tentativas restam", async () => {
    await emitir();

    expect(await conferir("000000")).toEqual({ status: "invalid", attemptsLeft: 4 });
  });

  it("bloqueia depois de 5 erros, e o código certo deixa de valer", async () => {
    await emitir();
    for (let i = 0; i < 5; i += 1) await conferir("000000");

    expect(await conferir(CODIGO)).toEqual({ status: "locked" });
    expect(await clinicCodeStatus(TELEFONE, AGORA)).toBeNull();
  });

  it("não passa de 5 tentativas com palpites ao mesmo tempo", async () => {
    await emitir();

    const respostas = await Promise.all(Array.from({ length: 12 }, () => conferir("000000")));

    expect(respostas.filter((r) => r.status === "locked").length).toBeGreaterThanOrEqual(7);
    expect((await db.otpChallenge.findFirstOrThrow()).attempts).toBe(5);
  });

  it("não aceita o mesmo código duas vezes", async () => {
    await emitir();
    await conferir(CODIGO);

    expect(await conferir(CODIGO)).toEqual({ status: "expired" });
  });

  it("invalida o código anterior ao emitir outro", async () => {
    await emitir(TELEFONE, AGORA, CODIGO);
    await emitir(TELEFONE, somarMinutos(AGORA, 1), "975310");

    expect(await conferir(CODIGO)).toMatchObject({ status: "invalid" });
    expect(await conferir("975310")).toMatchObject({ status: "ok" });
  });

  it.each(["012345", "012 345", " 012345 "])("aceita %j quando o código começa com zero", async (digitado) => {
    await emitir(TELEFONE, AGORA, "012345");

    expect(await conferir(digitado)).toMatchObject({ status: "ok" });
  });

  it("emite o mesmo código para vários celulares, cada um usa uma vez", async () => {
    await criarPaciente("José Silva", OUTRO_TELEFONE);

    const { code } = await db.$transaction((tx) =>
      issueSharedClinicCode(tx, { phones: [TELEFONE, OUTRO_TELEFONE], agora: AGORA }),
    );

    expect(await conferir(code)).toMatchObject({ status: "ok", patients: [{ firstName: "Maria" }] });
    expect(await conferir(code, { phone: OUTRO_TELEFONE })).toMatchObject({ status: "ok", patients: [{ firstName: "José" }] });
    expect(await conferir(code)).toEqual({ status: "expired" });
  });

  it("emitir código não mexe em nenhuma sessão", async () => {
    const jose = await criarPaciente("José Silva", OUTRO_TELEFONE);
    const maria = await db.patient.findFirstOrThrow({ where: { phone: TELEFONE } });
    await createPatientSession(maria.id, TELEFONE, AGORA);
    await createPatientSession(jose.id, OUTRO_TELEFONE, AGORA);
    const retrato = () => db.session.findMany({ orderBy: { id: "asc" } });
    const antes = await retrato();

    await emitir();
    await db.$transaction((tx) => issueSharedClinicCode(tx, { phones: [TELEFONE, OUTRO_TELEFONE], agora: AGORA }));

    expect(await retrato()).toEqual(antes);
  });

  it("guarda só o hash do código", async () => {
    await emitir();

    const desafio = await db.otpChallenge.findFirstOrThrow();
    expect(desafio.codeHash).not.toContain(CODIGO);
    expect(desafio.codeHash).toHaveLength(64);
  });

  it("informa até quando o código ativo vale", async () => {
    const { expiresAt } = await emitir();

    expect(expiresAt).toEqual(somarMinutos(AGORA, DIA_EM_MINUTOS));
    expect(await clinicCodeStatus(TELEFONE, AGORA)).toEqual({ expiresAt });
    expect(await clinicCodeStatus(TELEFONE, expiresAt)).toBeNull();
  });

  describe("número que não é de paciente", () => {
    it("se comporta igual na conferência: código errado e depois bloqueio", async () => {
      await emitir(DESCONHECIDO);

      const respostas = [];
      for (let i = 0; i < 5; i += 1) respostas.push(await conferir("123456", { phone: DESCONHECIDO }));

      expect(respostas[0]).toEqual({ status: "invalid", attemptsLeft: 4 });
      expect(respostas.at(-1)).toEqual({ status: "locked" });
    });
  });

  describe("limite por IP", () => {
    it("não gasta o limite com entradas certas (Wi-Fi da clínica)", async () => {
      const telefones = Array.from({ length: 25 }, (_, i) => telefoneNumero(i));
      for (const phone of telefones) {
        await criarPaciente(`Paciente ${phone}`, phone);
        await emitir(phone);
      }

      const respostas = [];
      for (const phone of telefones) respostas.push(await conferir(CODIGO, { phone }));

      expect(respostas.every((r) => r.status === "ok")).toBe(true);
      expect(await db.rateLimitEvent.count()).toBe(0);
    });

    it("bloqueia o IP depois de 20 tentativas erradas em 15 minutos", async () => {
      for (let i = 0; i < 20; i += 1) await conferir("000000", { phone: telefoneNumero(i) });
      await emitir();

      expect(await conferir(CODIGO)).toEqual({ status: "rate_limited" });
      expect(await conferir(CODIGO, { agora: somarMinutos(AGORA, JANELA_DO_IP_MIN) })).toMatchObject({
        status: "ok",
      });
    });

    it("conta código vencido como tentativa errada", async () => {
      await emitir();
      await conferir(CODIGO, { agora: somarMinutos(AGORA, DIA_EM_MINUTOS) });

      expect(await db.rateLimitEvent.count()).toBe(1);
    });

    it("não junta todo mundo num limite só quando o IP é desconhecido", async () => {
      for (let i = 0; i < 25; i += 1) await conferir("000000", { phone: telefoneNumero(i), ip: null });
      await emitir();

      expect(await conferir(CODIGO, { ip: null })).toMatchObject({ status: "ok" });
    });
  });
});
