import { describe, expect, it } from "vitest";
import { diasDaSemanaDe, lerDia, periodoDaAgenda } from "./periodo";

describe("periodoDaAgenda", () => {
  it("cobre o dia inteiro no horário de São Paulo", () => {
    const periodo = periodoDaAgenda("2026-11-20", "dia");

    expect(periodo.inicio.toISOString()).toBe("2026-11-20T03:00:00.000Z");
    expect(periodo.fim.toISOString()).toBe("2026-11-21T03:00:00.000Z");
    expect(periodo.dias).toEqual(["2026-11-20"]);
    expect(periodo.anterior).toBe("2026-11-19");
    expect(periodo.proximo).toBe("2026-11-21");
  });

  it("cobre de segunda a domingo na visão de semana", () => {
    // 2026-11-20 é sexta-feira; a semana começa na segunda, dia 16.
    const periodo = periodoDaAgenda("2026-11-20", "semana");

    expect(periodo.inicio.toISOString()).toBe("2026-11-16T03:00:00.000Z");
    expect(periodo.fim.toISOString()).toBe("2026-11-23T03:00:00.000Z");
    expect(periodo.dias).toHaveLength(7);
    expect(periodo.dias[0]).toBe("2026-11-16");
    expect(periodo.anterior).toBe("2026-11-13");
    expect(periodo.proximo).toBe("2026-11-27");
  });

  it("trata o domingo como último dia da semana", () => {
    expect(periodoDaAgenda("2026-11-22", "semana").dias[0]).toBe("2026-11-16");
  });
});

describe("diasDaSemanaDe", () => {
  it.each([
    ["2026-11-16", "segunda"],
    ["2026-11-20", "sexta"],
    ["2026-11-22", "domingo"],
  ])("lista de segunda a domingo a semana de %s (%s)", (dia) => {
    expect(diasDaSemanaDe(dia)).toEqual([
      "2026-11-16",
      "2026-11-17",
      "2026-11-18",
      "2026-11-19",
      "2026-11-20",
      "2026-11-21",
      "2026-11-22",
    ]);
  });
});

describe("lerDia", () => {
  const HOJE = new Date("2026-11-20T15:00:00Z");

  it.each([
    ["2026-12-01", "2026-12-01"],
    [undefined, "2026-11-20"],
    ["lixo", "2026-11-20"],
    ["2026-13-45", "2026-11-20"],
    [["2026-12-01", "x"], "2026-11-20"],
  ])("lê %j como %s", (parametro, esperado) => {
    expect(lerDia(parametro, HOJE)).toBe(esperado);
  });
});
