import { describe, expect, it } from "vitest";
import {
  formatPhoneDisplay,
  mascararTelefone,
  maskPhoneForLog,
  parseClinicPhoneBR,
  parsePhoneBR,
} from "./telefone";

describe("parsePhoneBR", () => {
  it.each([
    ["62 99999-1234", "+5562999991234"],
    ["(62) 99999-1234", "+5562999991234"],
    ["+55 (62) 99999-1234", "+5562999991234"],
    ["062999991234", "+5562999991234"],
    ["5562999991234", "+5562999991234"],
    ["62999991234", "+5562999991234"],
  ])("normaliza %s para E.164", (input, expected) => {
    expect(parsePhoneBR(input)).toEqual({ ok: true, value: expected });
  });

  it.each([
    ["99999-1234", "incompleto"],
    ["62 1234", "incompleto"],
    ["", "incompleto"],
    ["abc", "invalido"],
    ["62 39999-1234", "invalido"],
    ["02 99999-1234", "invalido"],
    ["62 99999-1234 5678", "invalido"],
  ])("recusa %s como %s", (input, expected) => {
    expect(parsePhoneBR(input)).toEqual({ ok: false, error: expected });
  });
});

describe("maskPhoneForLog", () => {
  it("esconde o meio do número", () => {
    expect(maskPhoneForLog("+5562999991234")).toBe("(62) 9****-1234");
  });

  it("não vaza nada quando o formato é inesperado", () => {
    expect(maskPhoneForLog("12345")).toBe("(telefone inválido)");
  });
});

describe("formatPhoneDisplay", () => {
  it("mostra o número como o paciente costuma ler", () => {
    expect(formatPhoneDisplay("+5562999991234")).toBe("(62) 99999-1234");
  });
});

describe("mascararTelefone", () => {
  it.each([
    ["", ""],
    ["6", "(6"],
    ["62", "(62"],
    ["629", "(62) 9"],
    ["6299999", "(62) 99999"],
    ["62999991234", "(62) 99999-1234"],
    ["(62) 99999-1234", "(62) 99999-1234"],
    ["629999912345678", "(62) 99999-1234"],
    ["62 abc 9", "(62) 9"],
  ])("formata %j como %j", (digitado, esperado) => {
    expect(mascararTelefone(digitado)).toBe(esperado);
  });
});

describe("mascararTelefone com o número digitado de outros jeitos", () => {
  it.each([
    ["062999991234", "(62) 99999-1234"],
    ["+55 (62) 99999-1234", "(62) 99999-1234"],
    ["5562999991234", "(62) 99999-1234"],
    ["0", ""],
    ["06", "(6"],
    ["55999991234", "(55) 99999-1234"],
  ])("formata %j como %j", (digitado, esperado) => {
    expect(mascararTelefone(digitado)).toBe(esperado);
  });

  it.each(["062999991234", "+55 (62) 99999-1234", "5562999991234"])(
    "o que a máscara mostra para %j continua sendo aceito na entrada",
    (digitado) => {
      expect(parsePhoneBR(mascararTelefone(digitado))).toEqual({ ok: true, value: "+5562999991234" });
    },
  );

  it.each([
    ["623", "(62) 3"],
    ["623946", "(62) 3946"],
    ["6239461000", "(62) 3946-1000"],
    ["62394610009", "(62) 3946-1000"],
  ])("formata o telefone fixo %j como %j", (digitado, esperado) => {
    expect(mascararTelefone(digitado)).toBe(esperado);
  });
});

describe("parseClinicPhoneBR", () => {
  it.each([
    ["(62) 3946-1000", "+556239461000"],
    ["062 3946 1000", "+556239461000"],
    ["+55 62 3946-1000", "+556239461000"],
    ["(62) 99999-1234", "+5562999991234"],
  ])("aceita %s, fixo ou celular", (input, expected) => {
    expect(parseClinicPhoneBR(input)).toEqual({ ok: true, value: expected });
  });

  it.each([
    ["3946-1000", "incompleto"],
    ["", "incompleto"],
    ["(62) 1946-1000", "invalido"],
    ["(02) 3946-1000", "invalido"],
  ])("recusa %s como %s", (input, expected) => {
    expect(parseClinicPhoneBR(input)).toEqual({ ok: false, error: expected });
  });

  it("mostra o telefone fixo como as pessoas costumam ler", () => {
    expect(formatPhoneDisplay("+556239461000")).toBe("(62) 3946-1000");
  });
});
