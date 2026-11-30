import { describe, expect, it } from "vitest";
import { contarPorDia, lerMes, ocupacaoDoDia, semanasDoMes, somarMeses } from "./calendario";

describe("ocupacaoDoDia", () => {
  it.each([
    [0, "livre"],
    [1, "pouca"],
    [9, "pouca"],
    [10, "media"],
    [19, "media"],
    [20, "cheia"],
    [35, "cheia"],
  ] as const)("classifica %i consultas como %s", (quantidade, esperada) => {
    expect(ocupacaoDoDia(quantidade)).toBe(esperada);
  });
});

describe("lerMes", () => {
  it.each([
    ["2026-12", "2026-12"],
    ["2026-13", undefined],
    ["2026-00", undefined],
    ["2026-1", undefined],
    ["", undefined],
    [undefined, undefined],
    [["2026-12"], undefined],
  ])("lê %j como %j", (parametro, esperado) => {
    expect(lerMes(parametro)).toBe(esperado);
  });
});

describe("somarMeses", () => {
  it.each([
    ["2026-11", 1, "2026-12"],
    ["2026-12", 1, "2027-01"],
    ["2026-01", -1, "2025-12"],
    ["2026-11", 0, "2026-11"],
  ])("%s + %i = %s", (mes, quantidade, esperado) => {
    expect(somarMeses(mes, quantidade)).toBe(esperado);
  });
});

describe("semanasDoMes", () => {
  it("cobre novembro de 2026 de segunda a domingo, com os dias vizinhos", () => {
    // 1/11/2026 é domingo; 30/11 é segunda.
    const semanas = semanasDoMes("2026-11");

    expect(semanas).toHaveLength(6);
    expect(semanas[0][0]).toBe("2026-10-26");
    expect(semanas[0][6]).toBe("2026-11-01");
    expect(semanas[5][0]).toBe("2026-11-30");
    expect(semanas[5][6]).toBe("2026-12-06");
    expect(semanas.every((semana) => semana.length === 7)).toBe(true);
  });

  it("usa só quatro semanas quando o mês começa na segunda e tem 28 dias", () => {
    // Fevereiro de 2027 começa numa segunda.
    const semanas = semanasDoMes("2027-02");

    expect(semanas).toHaveLength(4);
    expect(semanas[0][0]).toBe("2027-02-01");
    expect(semanas[3][6]).toBe("2027-02-28");
  });
});

describe("contarPorDia", () => {
  it("agrupa pelo dia de São Paulo, não pelo dia em UTC", () => {
    const contagem = contarPorDia([
      new Date("2026-11-20T13:00:00Z"),
      new Date("2026-11-20T20:00:00Z"),
      // 1h30 UTC do dia 21 ainda é 22h30 do dia 20 em São Paulo.
      new Date("2026-11-21T01:30:00Z"),
      new Date("2026-11-21T13:00:00Z"),
    ]);

    expect(contagem.get("2026-11-20")).toBe(3);
    expect(contagem.get("2026-11-21")).toBe(1);
    expect(contagem.get("2026-11-22")).toBeUndefined();
  });
});
