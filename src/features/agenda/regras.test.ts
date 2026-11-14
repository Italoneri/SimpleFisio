import { describe, expect, it } from "vitest";
import { expandirRecorrencia, resumoDaSerie } from "./recorrencia";
import { podeTransicionar } from "./status";

describe("expandirRecorrencia", () => {
  const TERCA_E_QUINTA = { diasDaSemana: [2, 4], hora: "14:00", semanas: 8, duracaoMin: 50 };

  it("gera 16 consultas para terça e quinta por 8 semanas", () => {
    // 2026-11-17 é uma terça-feira.
    const datas = expandirRecorrencia({ primeiroDia: "2026-11-17", ...TERCA_E_QUINTA });

    expect(datas).toHaveLength(16);
    expect(datas[0].startsAt.toISOString()).toBe("2026-11-17T17:00:00.000Z");
    expect(datas[0].endsAt.toISOString()).toBe("2026-11-17T17:50:00.000Z");
    expect(datas[1].startsAt.toISOString()).toBe("2026-11-19T17:00:00.000Z");
    expect(datas.at(-1)?.startsAt.toISOString()).toBe("2027-01-07T17:00:00.000Z");
  });

  it("começa no primeiro dia válido quando o primeiro dia não é um dos dias escolhidos", () => {
    // 2026-11-18 é quarta: a primeira consulta cai na quinta, e ainda são 8 semanas corridas.
    const datas = expandirRecorrencia({ primeiroDia: "2026-11-18", ...TERCA_E_QUINTA });

    expect(datas[0].startsAt.toISOString()).toBe("2026-11-19T17:00:00.000Z");
    expect(datas).toHaveLength(16);
  });

  it("mantém o horário local perto da meia-noite", () => {
    const datas = expandirRecorrencia({
      primeiroDia: "2026-11-17",
      diasDaSemana: [2],
      hora: "23:30",
      semanas: 2,
      duracaoMin: 50,
    });

    expect(datas.map((d) => d.startsAt.toISOString())).toEqual([
      "2026-11-18T02:30:00.000Z",
      "2026-11-25T02:30:00.000Z",
    ]);
  });

  it("não gera nada sem dias da semana", () => {
    expect(expandirRecorrencia({ primeiroDia: "2026-11-17", ...TERCA_E_QUINTA, diasDaSemana: [] })).toEqual([]);
  });
});

describe("resumoDaSerie", () => {
  it("descreve os dias, a hora e o período sem citar o profissional", () => {
    const resumo = resumoDaSerie({
      diasDaSemana: [4, 2],
      primeira: new Date("2026-11-17T17:00:00Z"),
      ultima: new Date("2027-01-07T17:00:00Z"),
    });

    expect(resumo).toBe("toda terça e quinta às 14h, de 17 de novembro a 7 de janeiro");
  });

  it("descreve um único dia da semana", () => {
    const resumo = resumoDaSerie({
      diasDaSemana: [1],
      primeira: new Date("2026-11-16T12:30:00Z"),
      ultima: new Date("2026-11-30T12:30:00Z"),
    });

    expect(resumo).toBe("toda segunda às 9h30, de 16 de novembro a 30 de novembro");
  });
});

describe("podeTransicionar", () => {
  const INICIO = new Date("2026-11-20T17:00:00Z");
  const ANTES = new Date("2026-11-20T16:00:00Z");
  const DEPOIS = new Date("2026-11-20T17:10:00Z");

  it.each([
    ["AGENDADA", "CONFIRMADA", "ADMIN", ANTES, true],
    ["AGENDADA", "CONFIRMADA", "PROFISSIONAL", ANTES, true],
    ["AGENDADA", "REALIZADA", "PROFISSIONAL", DEPOIS, true],
    ["CONFIRMADA", "FALTOU", "ADMIN", DEPOIS, true],
    ["AGENDADA", "REALIZADA", "PROFISSIONAL", ANTES, false],
    ["CONFIRMADA", "FALTOU", "ADMIN", ANTES, false],
    ["AGENDADA", "CANCELADA", "ADMIN", ANTES, true],
    ["CONFIRMADA", "CANCELADA", "ADMIN", DEPOIS, true],
    ["AGENDADA", "CANCELADA", "PROFISSIONAL", ANTES, false],
    ["REALIZADA", "FALTOU", "PROFISSIONAL", DEPOIS, true],
    ["FALTOU", "REALIZADA", "ADMIN", DEPOIS, true],
    ["CANCELADA", "AGENDADA", "ADMIN", ANTES, false],
    ["REALIZADA", "CANCELADA", "ADMIN", DEPOIS, false],
    ["REALIZADA", "AGENDADA", "ADMIN", DEPOIS, false],
    ["AGENDADA", "AGENDADA", "ADMIN", ANTES, false],
  ] as const)("%s → %s por %s", (de, para, role, agora, esperado) => {
    expect(podeTransicionar(de, para, { role, agora, startsAt: INICIO })).toBe(esperado);
  });
});
