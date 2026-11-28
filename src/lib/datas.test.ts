import { describe, expect, it } from "vitest";
import {
  deLocalParaUtc,
  diaLocal,
  diaRelativo,
  formatDataPorExtenso,
  formatDiaMesNumerico,
  formatHora,
  primeiroNome,
  somarDias,
} from "./datas";

describe("formatDataPorExtenso", () => {
  it("escreve dia da semana, data e hora cheia", () => {
    expect(formatDataPorExtenso(new Date("2026-11-20T17:00:00Z"))).toBe(
      "Sexta-feira, 20 de novembro, às 14h",
    );
  });

  it("mostra os minutos quando a hora não é cheia", () => {
    expect(formatDataPorExtenso(new Date("2026-11-20T17:30:00Z"))).toBe(
      "Sexta-feira, 20 de novembro, às 14h30",
    );
  });

  it("usa o dia de São Paulo perto da meia-noite", () => {
    expect(formatDataPorExtenso(new Date("2026-11-21T02:30:00Z"))).toBe(
      "Sexta-feira, 20 de novembro, às 23h30",
    );
  });
});

describe("formatHora", () => {
  it.each([
    ["2026-11-20T17:00:00Z", "14h"],
    ["2026-11-20T11:05:00Z", "8h05"],
  ])("formata %s como %s", (iso, expected) => {
    expect(formatHora(new Date(iso))).toBe(expected);
  });
});

describe("diaLocal", () => {
  it("devolve o dia de São Paulo, não o de UTC", () => {
    expect(diaLocal(new Date("2026-11-21T02:30:00Z"))).toBe("2026-11-20");
  });
});

describe("deLocalParaUtc", () => {
  it("converte dia e hora de São Paulo para UTC", () => {
    expect(deLocalParaUtc("2026-11-20", "14:00").toISOString()).toBe("2026-11-20T17:00:00.000Z");
  });

  it("passa para o dia seguinte em UTC quando é tarde da noite", () => {
    expect(deLocalParaUtc("2026-11-20", "23:30").toISOString()).toBe("2026-11-21T02:30:00.000Z");
  });
});

describe("somarDias", () => {
  it("atravessa a virada do mês", () => {
    expect(somarDias("2026-11-29", 3)).toBe("2026-12-02");
  });
});

describe("diaRelativo", () => {
  const agora = new Date("2026-11-19T13:00:00Z");

  it.each([
    ["2026-11-19T20:00:00Z", "hoje"],
    ["2026-11-20T17:00:00Z", "amanhã"],
    ["2026-11-21T02:30:00Z", "amanhã"],
    ["2026-11-21T17:00:00Z", null],
    ["2026-11-18T17:00:00Z", null],
  ])("classifica %s como %s", (iso, expected) => {
    expect(diaRelativo(new Date(iso), agora)).toBe(expected);
  });
});

describe("primeiroNome", () => {
  it.each([
    ["Maria das Dores", "Maria"],
    ["  José  ", "José"],
  ])("extrai o primeiro nome de %j", (nome, expected) => {
    expect(primeiroNome(nome)).toBe(expected);
  });
});

describe("formatDiaMesNumerico", () => {
  it("mostra dia e mês com dois dígitos, no fuso de São Paulo", () => {
    // 1h de 13/11 em UTC ainda é 22h de 12/11 em São Paulo.
    expect(formatDiaMesNumerico(new Date("2026-11-13T01:00:00Z"))).toBe("12/11");
  });
});
