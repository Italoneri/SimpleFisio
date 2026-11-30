import { describe, expect, it } from "vitest";
import {
  diasDoPadrao,
  diasEscolhidos,
  expandirRecorrencia,
  resumoDaSerie,
  resumoDeDatasAvulsas,
  resumoDoAvisoDaSerie,
} from "./recorrencia";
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

  describe("com datas puladas por atendimento suspenso", () => {
    const TERCAS = {
      diasDaSemana: [2],
      primeira: new Date("2026-11-17T17:00:00Z"),
      ultima: new Date("2026-12-15T17:00:00Z"),
    };

    it.each([
      ["uma data", ["2026-12-01T17:00:00Z"], ", menos 1 de dezembro"],
      ["duas datas", ["2026-11-24T17:00:00Z", "2026-12-08T17:00:00Z"], ", menos 24 de novembro e 8 de dezembro"],
      [
        "três datas",
        ["2026-11-24T17:00:00Z", "2026-12-01T17:00:00Z", "2026-12-08T17:00:00Z"],
        ", menos 24 de novembro, 1 de dezembro e 8 de dezembro",
      ],
    ])("diz %s que ficaram de fora", (_caso, puladas, final) => {
      const resumo = resumoDaSerie({ ...TERCAS, puladas: puladas.map((d) => new Date(d)) });

      expect(resumo).toBe(`toda terça às 14h, de 17 de novembro a 15 de dezembro${final}`);
    });

    it("não cita datas fora do período (a série só começa ou termina noutro dia)", () => {
      const resumo = resumoDaSerie({ ...TERCAS, puladas: [new Date("2026-11-10T17:00:00Z"), new Date("2026-12-22T17:00:00Z")] });

      expect(resumo).toBe("toda terça às 14h, de 17 de novembro a 15 de dezembro");
    });
  });
});

describe("diasDoPadrao", () => {
  it("usa só o primeiro dia quando nenhum dia da semana foi marcado", () => {
    expect(diasDoPadrao({ primeiroDia: "2026-12-01", diasDaSemana: [], semanas: 8 })).toEqual(["2026-12-01"]);
  });

  it("gera os dias da repetição", () => {
    expect(diasDoPadrao({ primeiroDia: "2026-12-01", diasDaSemana: [2], semanas: 3 })).toEqual([
      "2026-12-01",
      "2026-12-08",
      "2026-12-15",
    ]);
  });
});

describe("diasEscolhidos", () => {
  const PADRAO = ["2026-12-01", "2026-12-08", "2026-12-15"];

  it.each([
    ["mantém o padrão sem mudanças", [], [], PADRAO],
    ["tira um dia do padrão", ["2026-12-08"], [], ["2026-12-01", "2026-12-15"]],
    ["acrescenta um dia avulso em ordem", [], ["2026-12-10"], ["2026-12-01", "2026-12-08", "2026-12-10", "2026-12-15"]],
    ["não repete um avulso que já é do padrão", [], ["2026-12-08"], PADRAO],
    ["fica vazio quando tudo foi tirado", PADRAO, [], []],
  ])("%s", (_caso, desmarcadas, extras, esperado) => {
    expect(diasEscolhidos({ padrao: PADRAO, desmarcadas, extras })).toEqual(esperado);
  });
});

describe("resumoDeDatasAvulsas", () => {
  it("lista as datas e a hora", () => {
    const resumo = resumoDeDatasAvulsas([new Date("2026-12-02T17:00:00Z"), new Date("2026-12-09T17:00:00Z")]);

    expect(resumo).toBe("em 2 de dezembro e 9 de dezembro, às 14h");
  });

  it("dá a hora de cada data quando os horários variam", () => {
    const resumo = resumoDeDatasAvulsas([new Date("2026-12-02T17:00:00Z"), new Date("2026-12-09T18:30:00Z")]);

    expect(resumo).toBe("em 2 de dezembro às 14h e 9 de dezembro às 15h30");
  });
});

describe("resumoDoAvisoDaSerie", () => {
  const AGORA = new Date("2026-11-30T12:00:00Z");
  // Terças de dezembro às 14h: 1, 8, 15, 22 e 29.
  const TERCAS = { diasDaSemana: [2], primeiroDia: "2026-12-01", semanas: 5, hora: "14:00" };
  const as14h = (dia: string): Date => new Date(`2026-12-${dia}T17:00:00Z`);

  it("cita as datas tiradas, as suspensas e as avulsas", () => {
    const resumo = resumoDoAvisoDaSerie(
      {
        ...TERCAS,
        marcadas: [as14h("01"), as14h("10"), as14h("22"), as14h("29")],
        suspensas: [as14h("15")],
        desmarcadas: ["2026-12-08"],
      },
      AGORA,
    );

    expect(resumo).toBe(
      "toda terça às 14h, de 1 de dezembro a 29 de dezembro, menos 8 de dezembro e 15 de dezembro, e também em 10 de dezembro",
    );
  });

  it("cita as datas do padrão e as avulsas que ficaram em outro horário", () => {
    const resumo = resumoDoAvisoDaSerie(
      {
        ...TERCAS,
        marcadas: [as14h("01"), new Date("2026-12-08T12:00:00Z"), new Date("2026-12-10T13:00:00Z"), as14h("11"), as14h("15")],
        suspensas: [],
        desmarcadas: ["2026-12-22", "2026-12-29"],
      },
      AGORA,
    );

    expect(resumo).toBe(
      "toda terça às 14h, de 1 de dezembro a 15 de dezembro, mas em 8 de dezembro às 9h, e também em 10 de dezembro às 10h e 11 de dezembro",
    );
  });

  it("lista as datas quando não há repetição semanal", () => {
    const resumo = resumoDoAvisoDaSerie(
      { ...TERCAS, diasDaSemana: [], marcadas: [as14h("01"), as14h("03")], suspensas: [], desmarcadas: [] },
      AGORA,
    );

    expect(resumo).toBe("em 1 de dezembro e 3 de dezembro, às 14h");
  });

  it("não avisa quando todas as datas já passaram", () => {
    const resumo = resumoDoAvisoDaSerie({ ...TERCAS, marcadas: [as14h("01")], suspensas: [], desmarcadas: [] }, as14h("02"));

    expect(resumo).toBeNull();
  });
});

describe("podeTransicionar", () => {
  const INICIO = new Date("2026-11-20T17:00:00Z");
  const ANTES = new Date("2026-11-20T16:00:00Z");
  const DEPOIS = new Date("2026-11-20T17:10:00Z");

  it.each([
    ["AGENDADA", "CONFIRMADA", ANTES, true],
    ["AGENDADA", "REALIZADA", DEPOIS, true],
    ["CONFIRMADA", "FALTOU", DEPOIS, true],
    ["AGENDADA", "REALIZADA", ANTES, false],
    ["CONFIRMADA", "FALTOU", ANTES, false],
    ["AGENDADA", "CANCELADA", ANTES, true],
    ["CONFIRMADA", "CANCELADA", DEPOIS, true],
    ["REALIZADA", "FALTOU", DEPOIS, true],
    ["FALTOU", "REALIZADA", DEPOIS, true],
    ["CANCELADA", "AGENDADA", ANTES, false],
    ["REALIZADA", "CANCELADA", DEPOIS, false],
    ["REALIZADA", "AGENDADA", DEPOIS, false],
    ["AGENDADA", "AGENDADA", ANTES, false],
  ] as const)("%s → %s (agora: %s) dá %s", (de, para, agora, esperado) => {
    expect(podeTransicionar(de, para, { agora, startsAt: INICIO })).toBe(esperado);
  });
});
