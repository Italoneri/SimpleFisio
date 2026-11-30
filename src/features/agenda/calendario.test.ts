import { describe, expect, it } from "vitest";
import {
  contarPorDia,
  diasSuspensosComHorarios,
  diasSuspensosNoHorario,
  lerMes,
  ocupacaoDoDia,
  semanasDoMes,
  situacaoNoCalendario,
  somarMeses,
  suspensoesPorDia,
  textoDaSuspensaoNoDia,
  type PreviaDoCalendario,
} from "./calendario";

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

// São Paulo é UTC-3: 3 de dezembro às 0h local = 03:00Z.
const DIA_TODO_3_DEZ = { startsAt: new Date("2026-12-03T03:00:00Z"), endsAt: new Date("2026-12-04T02:59:00Z") };
const MANHA_3_DEZ = { startsAt: new Date("2026-12-03T11:00:00Z"), endsAt: new Date("2026-12-03T15:00:00Z") };

describe("suspensoesPorDia", () => {
  it("marca só o dia de uma suspensão do dia todo", () => {
    expect([...suspensoesPorDia([DIA_TODO_3_DEZ]).keys()]).toEqual(["2026-12-03"]);
  });

  it("divide em dois dias a suspensão que passa da meia-noite", () => {
    const noite = { startsAt: new Date("2026-12-03T23:00:00Z"), endsAt: new Date("2026-12-04T05:00:00Z") };

    const porDia = suspensoesPorDia([noite]);

    expect([...porDia.keys()]).toEqual(["2026-12-03", "2026-12-04"]);
    expect(porDia.get("2026-12-04")?.[0].startsAt.toISOString()).toBe("2026-12-04T03:00:00.000Z");
  });
});

describe("textoDaSuspensaoNoDia", () => {
  it.each([
    ["o dia todo", [DIA_TODO_3_DEZ], "atendimento suspenso o dia todo"],
    ["uma parte do dia", [MANHA_3_DEZ], "atendimento suspenso das 8h às 12h"],
  ])("descreve %s", (_caso, trechos, esperado) => {
    expect(textoDaSuspensaoNoDia("2026-12-03", trechos)).toBe(esperado);
  });
});

describe("diasSuspensosNoHorario", () => {
  it.each([
    ["dentro da suspensão parcial", "09:00", ["2026-12-03"]],
    ["fora da suspensão parcial", "14:00", []],
    ["que termina depois do início da suspensão", "07:30", ["2026-12-03"]],
  ])("considera a consulta %s", (_caso, hora, esperado) => {
    expect([...diasSuspensosNoHorario([MANHA_3_DEZ], { hora, duracaoMin: 50 })]).toEqual(esperado);
  });

  it("pega a consulta da noite anterior que avança sobre a suspensão", () => {
    expect([...diasSuspensosNoHorario([DIA_TODO_3_DEZ], { hora: "23:30", duracaoMin: 50 })]).toEqual([
      "2026-12-02",
      "2026-12-03",
    ]);
  });
});

describe("diasSuspensosComHorarios", () => {
  it.each([
    ["tira o dia que saiu da suspensão no horário próprio", "09:00", [["2026-12-03", "14:00"]], []],
    ["põe o dia que entrou na suspensão no horário próprio", "14:00", [["2026-12-03", "09:00"]], ["2026-12-03"]],
    ["mantém o horário geral nos outros dias", "09:00", [["2026-12-04", "14:00"]], ["2026-12-03"]],
  ] as const)("%s", (_caso, hora, proprios, esperado) => {
    const horaDoDia = new Map<string, string>(proprios);

    expect([...diasSuspensosComHorarios([MANHA_3_DEZ], { hora, duracaoMin: 50, horaDoDia })]).toEqual(esperado);
  });
});

describe("situacaoNoCalendario", () => {
  const PREVIA: PreviaDoCalendario = {
    hoje: "2026-12-01",
    padrao: new Set(["2026-12-01", "2026-12-08", "2026-12-15"]),
    escolhidos: new Set(["2026-12-01", "2026-12-10", "2026-12-15"]),
    suspensos: new Set(["2026-12-15", "2026-12-17"]),
  };

  it.each([
    ["2026-12-01", "marcada"],
    ["2026-12-10", "avulsa"],
    ["2026-12-08", "tirada"],
    ["2026-12-15", "suspensa_na_serie"],
    ["2026-12-17", "suspensa"],
    ["2026-12-20", "livre"],
    ["2026-11-30", "passado"],
  ] as const)("mostra %s como %s", (dia, esperada) => {
    expect(situacaoNoCalendario(dia, PREVIA)).toBe(esperada);
  });
});
