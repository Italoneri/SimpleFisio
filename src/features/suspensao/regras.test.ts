import { describe, expect, it } from "vitest";
import type { ReminderStatus } from "@/generated/prisma/client";
import { somarDias } from "@/lib/datas";
import {
  descreverSuspensao,
  ehDiaTodo,
  quandoDaSuspensao,
  quantasSeriamCanceladas,
  situacaoDoAviso,
  textoDoRecado,
  validarDias,
  validarIntervalo,
  type SituacaoDoAviso,
} from "./regras";

const AGORA = new Date("2026-12-01T13:00:00Z"); // terça, 10h em São Paulo
const QUARTA = "2026-12-02";

describe("validarIntervalo", () => {
  it("converte o horário de São Paulo para UTC", () => {
    expect(validarIntervalo({ dia: QUARTA, das: "08:00", as: "12:00" }, AGORA)).toEqual({
      ok: true,
      value: { startsAt: new Date("2026-12-02T11:00:00Z"), endsAt: new Date("2026-12-02T15:00:00Z") },
    });
  });

  it.each([
    ["dia impossível", { dia: "2026-13-45", das: "08:00", as: "12:00" }, "formato"],
    ["hora vazia", { dia: QUARTA, das: "", as: "12:00" }, "formato"],
    ["fim antes do início", { dia: QUARTA, das: "12:00", as: "08:00" }, "fim_antes_do_inicio"],
    ["fim igual ao início", { dia: QUARTA, das: "08:00", as: "08:00" }, "fim_antes_do_inicio"],
    ["inteiro no passado", { dia: "2026-12-01", das: "07:00", as: "09:00" }, "ja_passou"],
  ] as const)("recusa %s", (_caso, entrada, erro) => {
    expect(validarIntervalo(entrada, AGORA)).toEqual({ ok: false, error: erro });
  });

  it("aceita um intervalo que já começou mas ainda não terminou", () => {
    expect(validarIntervalo({ dia: "2026-12-01", das: "08:00", as: "18:00" }, AGORA).ok).toBe(true);
  });
});

describe("validarDias", () => {
  it("devolve um intervalo por dia, em ordem e sem repetir", () => {
    const resultado = validarDias({ dias: ["2026-12-04", QUARTA, "2026-12-04"], das: "08:00", as: "12:00" }, AGORA);

    expect(resultado).toEqual({
      ok: true,
      value: [
        { startsAt: new Date("2026-12-02T11:00:00Z"), endsAt: new Date("2026-12-02T15:00:00Z") },
        { startsAt: new Date("2026-12-04T11:00:00Z"), endsAt: new Date("2026-12-04T15:00:00Z") },
      ],
    });
  });

  it.each([
    ["nenhum dia", [], "sem_dias"],
    ["um dia que já passou", [QUARTA, "2026-11-30"], "ja_passou"],
    ["dias demais", Array.from({ length: 63 }, (_, i) => somarDias("2027-01-01", i)), "dias_demais"],
  ] as const)("recusa %s", (_caso, dias, erro) => {
    expect(validarDias({ dias, das: "08:00", as: "12:00" }, AGORA)).toEqual({ ok: false, error: erro });
  });
});

describe("quantasSeriamCanceladas", () => {
  const consulta = (inicio: string, fim: string) => ({
    startsAt: new Date(`2026-12-02T${inicio}:00Z`),
    endsAt: new Date(`2026-12-02T${fim}:00Z`),
  });
  // Das 8h às 12h em São Paulo.
  const MANHA = { startsAt: new Date("2026-12-02T11:00:00Z"), endsAt: new Date("2026-12-02T15:00:00Z") };

  it("conta as que encostam no intervalo e ainda não começaram", () => {
    const consultas = [
      consulta("10:30", "11:20"), // 7h30, avança sobre as 8h
      consulta("12:00", "12:50"),
      consulta("14:30", "15:20"), // 11h30, termina depois da suspensão
      consulta("15:00", "15:50"), // começa quando a suspensão termina
    ];

    expect(quantasSeriamCanceladas(consultas, MANHA, new Date("2026-12-02T10:00:00Z"))).toBe(3);
    // Às 7h40 a das 7h30 já começou: fica como está.
    expect(quantasSeriamCanceladas(consultas, MANHA, new Date("2026-12-02T10:40:00Z"))).toBe(2);
  });
});

describe("textos da suspensão", () => {
  const intervalo = (das: string, as: string) => {
    const resultado = validarIntervalo({ dia: QUARTA, das, as }, AGORA);
    if (!resultado.ok) throw new Error("intervalo deveria ser válido");
    return resultado.value;
  };

  it("reconhece o dia todo (00h às 23h59)", () => {
    expect(ehDiaTodo(intervalo("00:00", "23:59"))).toBe(true);
    expect(ehDiaTodo(intervalo("08:00", "23:59"))).toBe(false);
  });

  it("diz o dia sem horário quando é o dia todo", () => {
    expect(quandoDaSuspensao([intervalo("00:00", "23:59")])).toBe("na quarta-feira, 2 de dezembro");
    expect(descreverSuspensao(intervalo("00:00", "23:59"))).toBe("Quarta-feira, 2 de dezembro, o dia todo");
  });

  it("diz o horário quando é parte do dia", () => {
    expect(quandoDaSuspensao([intervalo("08:00", "12:30")])).toBe("na quarta-feira, 2 de dezembro, das 8h às 12h30");
  });

  describe("em vários dias", () => {
    const noDia = (dia: string, das: string, as: string) => {
      const resultado = validarIntervalo({ dia, das, as }, AGORA);
      if (!resultado.ok) throw new Error("intervalo deveria ser válido");
      return resultado.value;
    };

    it.each([
      ["o dia todo", "00:00", "23:59", "00:00", "23:59", "em 2 de dezembro e 4 de dezembro"],
      ["no mesmo horário", "08:00", "12:00", "08:00", "12:00", "em 2 de dezembro e 4 de dezembro, das 8h às 12h"],
      ["em horários diferentes", "08:00", "12:00", "00:00", "23:59", "em 2 de dezembro das 8h às 12h e 4 de dezembro"],
    ] as const)("lista os dias %s", (_caso, das1, as1, das2, as2, esperado) => {
      expect(quandoDaSuspensao([noDia(QUARTA, das1, as1), noDia("2026-12-04", das2, as2)])).toBe(esperado);
    });
  });

  it("usa “no” para sábado e domingo", () => {
    const sabado = validarIntervalo({ dia: "2026-12-05", das: "00:00", as: "23:59" }, AGORA);
    if (!sabado.ok) throw new Error("intervalo deveria ser válido");

    expect(quandoDaSuspensao([sabado.value])).toBe("no sábado, 5 de dezembro");
  });

  it("escreve o recado do Início para o paciente e para o responsável", () => {
    const nove = new Date("2026-12-02T12:00:00Z");

    expect(textoDoRecado(nove, null)).toBe(
      "Sua consulta de quarta-feira, 2 de dezembro, às 9h foi cancelada porque a clínica não terá atendimento. " +
        "Para marcar outro dia, ligue para a clínica.",
    );
    expect(textoDoRecado(nove, "Maria")).toBe(
      "A consulta de Maria de quarta-feira, 2 de dezembro, às 9h foi cancelada porque a clínica não terá atendimento. " +
        "Para marcar outro dia, ligue para a clínica.",
    );
  });
});

describe("situacaoDoAviso", () => {
  const QUANDO = new Date("2026-12-01T14:00:00Z");
  type Caso = [string, { status: ReminderStatus; seenAt: Date | null; calledAt: Date | null }, SituacaoDoAviso];

  it.each<Caso>([
    ["sem destino", { status: "SEM_DESTINO", seenAt: null, calledAt: null }, "precisa_ligar"],
    ["falhou", { status: "FALHOU", seenAt: null, calledAt: null }, "precisa_ligar"],
    ["pendente", { status: "PENDENTE", seenAt: null, calledAt: null }, "enviando"],
    ["enviando", { status: "ENVIANDO", seenAt: null, calledAt: null }, "enviando"],
    ["enviado", { status: "ENVIADO", seenAt: null, calledAt: null }, "enviado"],
    ["ignorado", { status: "IGNORADO", seenAt: null, calledAt: null }, "nao_enviado"],
    ["visto mesmo com falha", { status: "FALHOU", seenAt: QUANDO, calledAt: null }, "ciente"],
    ["visto depois da ligação", { status: "ENVIADO", seenAt: QUANDO, calledAt: QUANDO }, "ciente"],
    ["enviado e ligado", { status: "ENVIADO", seenAt: null, calledAt: QUANDO }, "avisado_por_telefone"],
    ["sem destino e ligado", { status: "SEM_DESTINO", seenAt: null, calledAt: QUANDO }, "avisado_por_telefone"],
  ])("%s", (_caso, aviso, situacao) => {
    expect(situacaoDoAviso(aviso)).toBe(situacao);
  });
});
