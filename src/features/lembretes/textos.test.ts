import { describe, expect, it } from "vitest";
import type { ReminderKind } from "@/generated/prisma/client";
import { montarTexto, type DadosDoTexto } from "./textos";

const AGORA = new Date("2026-11-19T13:00:00Z"); // quinta, 10h em São Paulo
const BASE: DadosDoTexto = {
  nomeDoPaciente: "Maria das Dores Silva",
  clinicName: "Clínica-Escola de Fisioterapia",
  startsAt: new Date("2026-11-20T17:00:00Z"),
  resumo: "toda terça e quinta às 14h, de 17 de novembro a 7 de janeiro",
  agora: AGORA,
  terceiraPessoa: false,
  // Quarta-feira, 25 de novembro, das 8h às 12h em São Paulo.
  suspensao: {
    intervalos: [{ startsAt: new Date("2026-11-25T11:00:00Z"), endsAt: new Date("2026-11-25T15:00:00Z") }],
    consultas: 1,
  },
};

/** Cabe inteiro na notificação do celular, sem o "…" no fim. */
const LIMITE_DO_TEXTO = 120;

const TIPOS: ReminderKind[] = [
  "LEMBRETE",
  "CRIADA",
  "REMARCADA",
  "CANCELADA",
  "SERIE_CRIADA",
  "SERIE_CANCELADA",
  "ATENDIMENTO_SUSPENSO",
];

describe("montarTexto", () => {
  it("escreve o lembrete numa frase curta, com a clínica no título", () => {
    expect(montarTexto("LEMBRETE", BASE)).toEqual({
      title: "Clínica-Escola de Fisioterapia",
      body: "Lembrete: sua consulta é amanhã às 14h.",
    });
  });

  it.each(TIPOS)("%s é curto, sem link, sem aviso contra golpes e sem o nome completo", (kind) => {
    const { body } = montarTexto(kind, BASE);

    expect(body.length).toBeLessThanOrEqual(LIMITE_DO_TEXTO);
    expect(body).not.toMatch(/https?:|www\.|\.com|\.br|wa\.me/i);
    expect(body).not.toMatch(/Pix|dinheiro|Olá/);
    expect(body).not.toContain("Dores");
    expect(body).not.toContain("Silva");
  });

  it.each([
    ["hoje, no mesmo dia", "2026-11-19T20:00:00Z", "Lembrete: sua consulta é hoje às 17h."],
    // 23h30 de sexta em São Paulo já é sábado em UTC.
    ["amanhã no horário de São Paulo, perto da meia-noite", "2026-11-21T02:30:00Z", "Lembrete: sua consulta é amanhã às 23h30."],
    ["o dia por extenso quando é mais distante", "2026-11-24T17:00:00Z", "Lembrete: sua consulta é terça-feira, 24 de novembro, às 14h."],
  ])("diz %s", (_caso, inicio, esperado) => {
    expect(montarTexto("LEMBRETE", { ...BASE, startsAt: new Date(inicio) }).body).toBe(esperado);
  });

  it.each([
    ["CRIADA", "Consulta marcada: amanhã às 14h."],
    ["REMARCADA", "Sua consulta mudou para amanhã às 14h."],
    ["CANCELADA", "Sua consulta de amanhã às 14h foi cancelada."],
    ["SERIE_CRIADA", `Consultas marcadas: ${BASE.resumo}.`],
  ] as const)("avisa %s", (kind, esperado) => {
    expect(montarTexto(kind, BASE).body).toBe(esperado);
  });

  it("resume o cancelamento da série", () => {
    expect(montarTexto("SERIE_CANCELADA", { ...BASE, resumo: "a partir de 19 de novembro" }).body).toBe(
      "Suas consultas a partir de 19 de novembro foram canceladas.",
    );
  });

  describe("atendimento suspenso", () => {
    const DIA_TODO = { startsAt: new Date("2026-11-25T03:00:00Z"), endsAt: new Date("2026-11-26T02:59:00Z") };
    const DIA_TODO_27 = { startsAt: new Date("2026-11-27T03:00:00Z"), endsAt: new Date("2026-11-28T02:59:00Z") };

    it.each([
      ["uma consulta, parte do dia", BASE, "Sem atendimento na quarta-feira, 25 de novembro, das 8h às 12h. Sua consulta foi cancelada."],
      [
        "várias consultas, dia todo",
        { ...BASE, suspensao: { intervalos: [DIA_TODO], consultas: 2 } },
        "Sem atendimento na quarta-feira, 25 de novembro. Suas consultas foram canceladas.",
      ],
      [
        "consultas em vários dias, uma mensagem só",
        { ...BASE, suspensao: { intervalos: [DIA_TODO, DIA_TODO_27], consultas: 2 } },
        "Sem atendimento em 25 de novembro e 27 de novembro. Suas consultas foram canceladas.",
      ],
    ] as const)("%s", (_caso, dados, esperado) => {
      expect(montarTexto("ATENDIMENTO_SUSPENSO", dados).body).toBe(esperado);
    });

    it.each([
      [1, "A consulta de Maria foi cancelada."],
      [3, "As consultas de Maria foram canceladas."],
    ] as const)("fala do paciente em terceira pessoa com %i consulta(s)", (consultas, frase) => {
      const dados: DadosDoTexto = { ...BASE, terceiraPessoa: true, suspensao: { intervalos: [DIA_TODO], consultas } };

      expect(montarTexto("ATENDIMENTO_SUSPENSO", dados).body).toBe(`Sem atendimento na quarta-feira, 25 de novembro. ${frase}`);
    });
  });

  describe("paciente com responsável (terceira pessoa)", () => {
    const COM_RESPONSAVEL: DadosDoTexto = { ...BASE, terceiraPessoa: true };
    const RESUMO = "toda terça e quinta às 14h, de 17 de novembro a 7 de janeiro";

    it.each([
      ["LEMBRETE", "Lembrete: a consulta de Maria é amanhã às 14h."],
      ["CRIADA", "Consulta de Maria marcada: amanhã às 14h."],
      ["REMARCADA", "A consulta de Maria mudou para amanhã às 14h."],
      ["CANCELADA", "A consulta de Maria de amanhã às 14h foi cancelada."],
      ["SERIE_CRIADA", `Consultas de Maria marcadas: ${RESUMO}.`],
      ["SERIE_CANCELADA", `As consultas de Maria ${RESUMO} foram canceladas.`],
    ] as const)("%s fala do paciente pelo primeiro nome", (kind, esperado) => {
      expect(montarTexto(kind, COM_RESPONSAVEL).body).toBe(esperado);
    });

    it.each(TIPOS)("%s não usa “você” nem “sua”", (kind) => {
      expect(montarTexto(kind, COM_RESPONSAVEL).body).not.toMatch(/(^|\s)(você|sua|suas)(?=[\s.,:]|$)/i);
    });
  });
});
