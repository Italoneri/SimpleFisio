import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { somarMinutos } from "@/lib/datas";
import { criarConfiguracoes, criarPaciente, resetDb } from "@/test/db";
import { clinicCodeStatus, issueClinicCode, otpSmsText, requestOtp, verifyOtp } from "./otp";
import { ConsoleSmsProvider } from "./sms/console";
import type { SmsProvider } from "./sms/SmsProvider";

const TELEFONE = "+5562900000001";
const DESCONHECIDO = "+5562900000555";
const IP = "203.0.113.7";
const AGORA = new Date("2026-11-20T15:00:00Z");

class SmsFalso implements SmsProvider {
  readonly enviados: { para: string; texto: string }[] = [];

  async send(para: string, texto: string): Promise<void> {
    this.enviados.push({ para, texto });
  }

  ultimoCodigo(): string {
    const codigo = /\b\d{6}\b/.exec(this.enviados.at(-1)?.texto ?? "")?.[0];
    if (!codigo) throw new Error("nenhum código enviado");
    return codigo;
  }
}

const codigoErrado = (certo: string): string => (certo === "000000" ? "111111" : "000000");

describe("otp", () => {
  let sms: SmsFalso;

  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
    await criarPaciente("Maria das Dores", TELEFONE);
    sms = new SmsFalso();
  });

  const pedir = (phone = TELEFONE, agora = AGORA) => requestOtp({ phone, ip: IP }, { sms, agora });

  it("envia o código por SMS com o texto contra golpes", async () => {
    await pedir();

    expect(sms.enviados).toHaveLength(1);
    expect(sms.enviados[0].para).toBe(TELEFONE);
    expect(sms.enviados[0].texto).toBe(otpSmsText("Clínica Teste", sms.ultimoCodigo()));
    expect(sms.enviados[0].texto).toContain("Nunca passe este código para ninguém");
  });

  it("aceita o código certo e devolve o paciente do número", async () => {
    await pedir();

    const resultado = await verifyOtp({ phone: TELEFONE, code: sms.ultimoCodigo() }, { agora: AGORA });

    expect(resultado).toMatchObject({ status: "ok", patients: [{ firstName: "Maria" }] });
  });

  it("devolve os dois pacientes quando o celular é compartilhado", async () => {
    await criarPaciente("José Silva", TELEFONE);
    await pedir();

    const resultado = await verifyOtp({ phone: TELEFONE, code: sms.ultimoCodigo() }, { agora: AGORA });

    expect(resultado.status === "ok" && resultado.patients.map((p) => p.firstName).sort()).toEqual([
      "José",
      "Maria",
    ]);
  });

  it("não inclui paciente inativo ou anonimizado", async () => {
    await db.patient.create({ data: { name: "Inativa", phone: TELEFONE, active: false } });
    await pedir();

    const resultado = await verifyOtp({ phone: TELEFONE, code: sms.ultimoCodigo() }, { agora: AGORA });

    expect(resultado.status === "ok" && resultado.patients).toHaveLength(1);
  });

  it("recusa o código errado e diz quantas tentativas restam", async () => {
    await pedir();

    const resultado = await verifyOtp(
      { phone: TELEFONE, code: codigoErrado(sms.ultimoCodigo()) },
      { agora: AGORA },
    );

    expect(resultado).toEqual({ status: "invalid", attemptsLeft: 4 });
  });

  it("bloqueia depois de 5 erros, e o código certo deixa de valer", async () => {
    await pedir();
    const certo = sms.ultimoCodigo();
    const errado = codigoErrado(certo);

    const respostas = [];
    for (let i = 0; i < 5; i += 1) {
      respostas.push(await verifyOtp({ phone: TELEFONE, code: errado }, { agora: AGORA }));
    }

    expect(respostas.at(-1)).toEqual({ status: "locked" });
    expect(await verifyOtp({ phone: TELEFONE, code: certo }, { agora: AGORA })).toEqual({
      status: "locked",
    });
  });

  it("recusa código vencido depois de 10 minutos", async () => {
    await pedir();

    const resultado = await verifyOtp(
      { phone: TELEFONE, code: sms.ultimoCodigo() },
      { agora: somarMinutos(AGORA, 11) },
    );

    expect(resultado).toEqual({ status: "expired" });
  });

  it("não aceita o mesmo código duas vezes", async () => {
    await pedir();
    const codigo = sms.ultimoCodigo();
    await verifyOtp({ phone: TELEFONE, code: codigo }, { agora: AGORA });

    expect(await verifyOtp({ phone: TELEFONE, code: codigo }, { agora: AGORA })).toEqual({
      status: "expired",
    });
  });

  it("invalida o código antigo quando um novo é pedido", async () => {
    await pedir();
    const antigo = sms.ultimoCodigo();
    await pedir(TELEFONE, somarMinutos(AGORA, 1));
    const novo = sms.ultimoCodigo();

    if (antigo !== novo) {
      expect(await verifyOtp({ phone: TELEFONE, code: antigo }, { agora: AGORA })).toMatchObject({
        status: "invalid",
      });
    }
    expect(await verifyOtp({ phone: TELEFONE, code: novo }, { agora: AGORA })).toMatchObject({
      status: "ok",
    });
  });

  it.each(["012345", "012 345", " 012345 "])("aceita %j quando o código começa com zero", async (digitado) => {
    await requestOtp({ phone: TELEFONE, ip: IP }, { sms, agora: AGORA, gerarCodigo: () => "012345" });

    expect(await verifyOtp({ phone: TELEFONE, code: digitado }, { agora: AGORA })).toMatchObject({
      status: "ok",
    });
  });

  it("guarda só o hash do código", async () => {
    await pedir();

    const desafio = await db.otpChallenge.findFirstOrThrow();
    expect(desafio.codeHash).not.toContain(sms.ultimoCodigo());
    expect(desafio.codeHash).toHaveLength(64);
  });

  it("limita a 3 códigos por telefone a cada 15 minutos", async () => {
    const respostas = [];
    for (let i = 0; i < 4; i += 1) respostas.push(await pedir(TELEFONE, somarMinutos(AGORA, i)));

    expect(respostas.map((r) => r.status)).toEqual(["sent", "sent", "sent", "rate_limited"]);
    expect(sms.enviados).toHaveLength(3);
  });

  it("libera novo código depois que a janela de 15 minutos passa", async () => {
    for (let i = 0; i < 3; i += 1) await pedir(TELEFONE, AGORA);

    expect(await pedir(TELEFONE, somarMinutos(AGORA, 16))).toEqual({ status: "sent" });
  });

  it("limita a 10 códigos por IP por hora", async () => {
    const respostas = [];
    for (let i = 0; i < 11; i += 1) {
      respostas.push(await pedir(`+55629000010${String(i).padStart(2, "0")}`, AGORA));
    }

    expect(respostas.filter((r) => r.status === "sent")).toHaveLength(10);
    expect(respostas.at(-1)).toEqual({ status: "rate_limited" });
  });

  it("não junta todo mundo num limite só quando o IP é desconhecido", async () => {
    const respostas = [];
    for (let i = 0; i < 12; i += 1) {
      const phone = `+55629000020${String(i).padStart(2, "0")}`;
      respostas.push(await requestOtp({ phone, ip: null }, { sms, agora: AGORA }));
    }

    expect(respostas.every((r) => r.status === "sent")).toBe(true);
  });

  describe("código da clínica", () => {
    const CODIGO = "246810";
    const DIA_EM_MINUTOS = 24 * 60;

    const emitir = (agora = AGORA, codigo = CODIGO) =>
      db.$transaction((tx) => issueClinicCode(tx, { phone: TELEFONE, agora, gerarCodigo: () => codigo }));

    const conferir = (code: string, agora = AGORA) => verifyOtp({ phone: TELEFONE, code }, { agora });

    it("aceita o código da clínica dentro de 24 horas", async () => {
      await emitir();

      expect(await conferir(CODIGO, somarMinutos(AGORA, DIA_EM_MINUTOS - 1))).toMatchObject({ status: "ok" });
    });

    it("recusa o código da clínica ao completar 24 horas", async () => {
      await emitir();

      expect(await conferir(CODIGO, somarMinutos(AGORA, DIA_EM_MINUTOS))).toEqual({ status: "expired" });
    });

    it("mantém o código da clínica quando o paciente pede código por SMS", async () => {
      await emitir();
      await pedir();

      expect(await conferir(CODIGO)).toMatchObject({ status: "ok" });
    });

    it("não consome o código da clínica quando a entrada é pelo SMS", async () => {
      await emitir();
      await requestOtp({ phone: TELEFONE, ip: IP }, { sms, agora: AGORA, gerarCodigo: () => "135790" });

      expect(await conferir("135790")).toMatchObject({ status: "ok" });
      expect(await conferir(CODIGO)).toMatchObject({ status: "ok" });
    });

    it("conta o palpite errado nos dois códigos ativos", async () => {
      await emitir();
      await requestOtp({ phone: TELEFONE, ip: IP }, { sms, agora: AGORA, gerarCodigo: () => "135790" });

      expect(await conferir("000000")).toEqual({ status: "invalid", attemptsLeft: 4 });
      const tentativas = (await db.otpChallenge.findMany()).map((d) => d.attempts);
      expect(tentativas).toEqual([1, 1]);
    });

    it("não passa de 5 tentativas por código com palpites ao mesmo tempo", async () => {
      await emitir();
      await requestOtp({ phone: TELEFONE, ip: IP }, { sms, agora: AGORA, gerarCodigo: () => "135790" });

      const respostas = await Promise.all(Array.from({ length: 12 }, () => conferir("000000")));

      expect(respostas.filter((r) => r.status === "locked").length).toBeGreaterThanOrEqual(4);
      expect((await db.otpChallenge.findMany()).map((d) => d.attempts)).toEqual([5, 5]);
      expect(await conferir(CODIGO)).toEqual({ status: "locked" });
    });

    it("não aceita o código da clínica duas vezes", async () => {
      await emitir();
      await conferir(CODIGO);

      expect(await conferir(CODIGO)).toEqual({ status: "expired" });
    });

    it("invalida o código anterior da clínica ao emitir outro", async () => {
      await emitir(AGORA, CODIGO);
      await emitir(somarMinutos(AGORA, 1), "975310");

      expect(await conferir(CODIGO)).toMatchObject({ status: "invalid" });
      expect(await conferir("975310")).toMatchObject({ status: "ok" });
    });

    it("bloqueia o código da clínica depois de 5 erros", async () => {
      await emitir();
      for (let i = 0; i < 5; i += 1) await conferir("000000");

      expect(await conferir(CODIGO)).toEqual({ status: "locked" });
      expect(await clinicCodeStatus(TELEFONE, AGORA)).toBeNull();
    });

    it("guarda só o hash e marca a origem", async () => {
      await emitir();

      const desafio = await db.otpChallenge.findFirstOrThrow();
      expect(desafio.origin).toBe("CLINICA");
      expect(desafio.codeHash).not.toContain(CODIGO);
    });

    it("informa até quando o código ativo vale", async () => {
      const { expiresAt } = await emitir();

      expect(expiresAt).toEqual(somarMinutos(AGORA, DIA_EM_MINUTOS));
      expect(await clinicCodeStatus(TELEFONE, AGORA)).toEqual({ expiresAt });
      expect(await clinicCodeStatus(TELEFONE, expiresAt)).toBeNull();
    });
  });

  describe("número que não é de paciente", () => {
    it("responde igual a um número cadastrado, sem enviar SMS", async () => {
      expect(await pedir(DESCONHECIDO)).toEqual({ status: "sent" });
      expect(sms.enviados).toHaveLength(0);
    });

    it("se comporta igual na conferência: código errado e depois bloqueio", async () => {
      await pedir(DESCONHECIDO);

      const respostas = [];
      for (let i = 0; i < 5; i += 1) {
        respostas.push(await verifyOtp({ phone: DESCONHECIDO, code: "123456" }, { agora: AGORA }));
      }

      expect(respostas[0]).toEqual({ status: "invalid", attemptsLeft: 4 });
      expect(respostas.at(-1)).toEqual({ status: "locked" });
    });
  });
});

describe("ConsoleSmsProvider", () => {
  it("recusa enviar em produção", async () => {
    const provider = new ConsoleSmsProvider("production");

    await expect(provider.send(TELEFONE, "texto")).rejects.toThrow(/produção/);
  });
});
