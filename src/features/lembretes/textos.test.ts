import { describe, expect, it } from "vitest";
import type { ReminderKind } from "@/generated/prisma/client";
import { FINAL_CONTRA_GOLPES, montarTexto, type DadosDoTexto } from "./textos";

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
  it("escreve o lembrete com primeiro nome, dia, horário e clínica", () => {
    expect(montarTexto("LEMBRETE", BASE).body).toBe(
      "Olá, Maria. Lembrete da Clínica-Escola de Fisioterapia: você tem consulta amanhã, sexta-feira, 20 de novembro, às 14h. " +
        "Para ver os detalhes, abra o aplicativo pelo ícone na tela do seu celular. " +
        "A clínica nunca pede dinheiro, Pix ou senhas.",
    );
  });

  it("usa o nome da clínica como título", () => {
    expect(montarTexto("LEMBRETE", BASE).title).toBe("Clínica-Escola de Fisioterapia");
  });

  it.each(TIPOS)("%s não tem link e termina com o aviso contra golpes", (kind) => {
    const { body } = montarTexto(kind, BASE);

    expect(body).not.toMatch(/https?:|www\.|\.com|\.br|wa\.me/i);
    expect(body.endsWith(FINAL_CONTRA_GOLPES)).toBe(true);
    expect(FINAL_CONTRA_GOLPES).toContain("A clínica nunca pede dinheiro, Pix ou senhas.");
  });

  it.each(TIPOS)("%s usa só o primeiro nome do paciente", (kind) => {
    const { body } = montarTexto(kind, BASE);

    expect(body.startsWith("Olá, Maria.")).toBe(true);
    expect(body).not.toContain("Dores");
    expect(body).not.toContain("Silva");
  });

  it("diz “hoje” para consulta no mesmo dia", () => {
    const body = montarTexto("LEMBRETE", { ...BASE, startsAt: new Date("2026-11-19T20:00:00Z") }).body;

    expect(body).toContain("você tem consulta hoje, quinta-feira, 19 de novembro, às 17h.");
  });

  it("calcula “amanhã” no horário de São Paulo, mesmo perto da meia-noite", () => {
    // 23h30 de sexta em São Paulo já é sábado em UTC.
    const body = montarTexto("LEMBRETE", { ...BASE, startsAt: new Date("2026-11-21T02:30:00Z") }).body;

    expect(body).toContain("amanhã, sexta-feira, 20 de novembro, às 23h30.");
  });

  it("não diz hoje nem amanhã para consulta mais distante", () => {
    const body = montarTexto("LEMBRETE", { ...BASE, startsAt: new Date("2026-11-24T17:00:00Z") }).body;

    expect(body).toContain("você tem consulta terça-feira, 24 de novembro, às 14h.");
  });

  it("avisa de consulta criada, remarcada e cancelada", () => {
    expect(montarTexto("CRIADA", BASE).body).toContain(
      "A Clínica-Escola de Fisioterapia marcou uma consulta para você: amanhã, sexta-feira, 20 de novembro, às 14h.",
    );
    expect(montarTexto("REMARCADA", BASE).body).toContain(
      "mudou o dia da sua consulta. Agora ela é amanhã, sexta-feira, 20 de novembro, às 14h.",
    );
    expect(montarTexto("CANCELADA", BASE).body).toContain(
      "cancelou sua consulta de amanhã, sexta-feira, 20 de novembro, às 14h. Para marcar outro dia, ligue para a clínica.",
    );
  });

  it("resume a série numa mensagem só", () => {
    expect(montarTexto("SERIE_CRIADA", BASE).body).toContain(
      "marcou suas consultas: toda terça e quinta às 14h, de 17 de novembro a 7 de janeiro.",
    );
    expect(montarTexto("SERIE_CANCELADA", { ...BASE, resumo: "a partir de 19 de novembro" }).body).toContain(
      "cancelou suas consultas a partir de 19 de novembro. Para marcar outro dia, ligue para a clínica.",
    );
  });

  describe("atendimento suspenso", () => {
    const CLINICA = "Clínica-Escola de Fisioterapia";
    const DIA_TODO = { startsAt: new Date("2026-11-25T03:00:00Z"), endsAt: new Date("2026-11-26T02:59:00Z") };
    const DIA_TODO_27 = { startsAt: new Date("2026-11-27T03:00:00Z"), endsAt: new Date("2026-11-28T02:59:00Z") };

    it.each([
      ["uma consulta, parte do dia", BASE, `A ${CLINICA} não terá atendimento na quarta-feira, 25 de novembro, das 8h às 12h. Sua consulta foi cancelada.`],
      [
        "várias consultas, dia todo",
        { ...BASE, suspensao: { intervalos: [DIA_TODO], consultas: 2 } },
        `A ${CLINICA} não terá atendimento na quarta-feira, 25 de novembro. Suas consultas foram canceladas.`,
      ],
      [
        "consultas em vários dias, uma mensagem só",
        { ...BASE, suspensao: { intervalos: [DIA_TODO, DIA_TODO_27], consultas: 2 } },
        `A ${CLINICA} não terá atendimento em 25 de novembro e 27 de novembro. Suas consultas foram canceladas.`,
      ],
    ] as const)("%s", (_caso, dados, frase) => {
      expect(montarTexto("ATENDIMENTO_SUSPENSO", dados).body).toBe(
        `Olá, Maria. ${frase} Para marcar outro dia, ligue para a clínica. ${FINAL_CONTRA_GOLPES}`,
      );
    });

    it.each([
      [1, "A consulta de Maria foi cancelada."],
      [3, "As consultas de Maria foram canceladas."],
    ] as const)("fala do paciente em terceira pessoa com %i consulta(s)", (consultas, frase) => {
      const dados: DadosDoTexto = { ...BASE, terceiraPessoa: true, suspensao: { intervalos: [DIA_TODO], consultas } };

      expect(montarTexto("ATENDIMENTO_SUSPENSO", dados).body).toBe(
        `A ${CLINICA} não terá atendimento na quarta-feira, 25 de novembro. ${frase} ` +
          `Para marcar outro dia, ligue para a clínica. ${FINAL_CONTRA_GOLPES}`,
      );
    });
  });

  describe("paciente com responsável (terceira pessoa)", () => {
    const COM_RESPONSAVEL: DadosDoTexto = { ...BASE, terceiraPessoa: true };
    const CLINICA = "Clínica-Escola de Fisioterapia";
    const QUANDO = "amanhã, sexta-feira, 20 de novembro, às 14h";
    const RESUMO = "toda terça e quinta às 14h, de 17 de novembro a 7 de janeiro";

    it.each([
      ["LEMBRETE", `Lembrete da ${CLINICA}: a consulta de Maria é ${QUANDO}.`],
      ["CRIADA", `A ${CLINICA} marcou uma consulta para Maria: ${QUANDO}.`],
      ["REMARCADA", `A ${CLINICA} mudou o dia da consulta de Maria. Agora ela é ${QUANDO}.`],
      ["CANCELADA", `A ${CLINICA} cancelou a consulta de Maria de ${QUANDO}. Para marcar outro dia, ligue para a clínica.`],
      ["SERIE_CRIADA", `A ${CLINICA} marcou as consultas de Maria: ${RESUMO}.`],
      ["SERIE_CANCELADA", `A ${CLINICA} cancelou as consultas de Maria ${RESUMO}. Para marcar outro dia, ligue para a clínica.`],
    ] as const)("%s fala do paciente sem saudação", (kind, corpo) => {
      expect(montarTexto(kind, COM_RESPONSAVEL).body).toBe(`${corpo} ${FINAL_CONTRA_GOLPES}`);
    });

    it.each(TIPOS)("%s não usa “Olá” nem “você”, sem link e com o aviso contra golpes", (kind) => {
      const { body } = montarTexto(kind, COM_RESPONSAVEL);

      expect(body).not.toContain("Olá");
      expect(body.replace(FINAL_CONTRA_GOLPES, "")).not.toMatch(/(^|\s)(você|sua|suas)(?=[\s.,:]|$)/i);
      expect(body).not.toMatch(/https?:|www\.|\.com|\.br|wa\.me/i);
      expect(body).not.toContain("Silva");
      expect(body.endsWith(FINAL_CONTRA_GOLPES)).toBe(true);
    });
  });
});
