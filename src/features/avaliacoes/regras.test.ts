import { describe, expect, it } from "vitest";
import { somarMinutos } from "@/lib/datas";
import {
  consultaParaAvaliar,
  limiteDosComentariosAntigos,
  normalizarComentario,
  quemResponde,
  rotuloDaNota,
  type ConsultaAvaliavel,
  type Nota,
  type RespostaDaPessoa,
} from "./regras";

const AGORA = new Date("2026-12-03T18:00:00Z"); // quinta, 15h em São Paulo
const MINUTOS_POR_DIA = 24 * 60;

function consulta(id: string, terminouEm: Date, extra: Partial<ConsultaAvaliavel> = {}): ConsultaAvaliavel {
  return {
    id,
    startsAt: somarMinutos(terminouEm, -50),
    endsAt: terminouEm,
    status: "REALIZADA",
    patientResponse: null,
    ...extra,
  };
}

const respostaEm = (appointmentId: string, createdAt: string): RespostaDaPessoa => ({
  appointmentId,
  createdAt: new Date(createdAt),
});

describe("quemResponde", () => {
  const paciente = { phone: "+5562900000001" };
  const responsaveis = [
    { id: "g1", phone: "+5562900000031" },
    { id: "g2", phone: "+5562900000032" },
  ];

  it.each([
    ["celular do paciente", paciente, "+5562900000001", { tipo: "PACIENTE" }],
    ["celular do responsável g2", paciente, "+5562900000032", { tipo: "RESPONSAVEL", guardianId: "g2" }],
    ["outro celular", paciente, "+5562900000077", null],
    ["paciente sem celular e celular de g1", { phone: null }, "+5562900000031", { tipo: "RESPONSAVEL", guardianId: "g1" }],
  ])("%s", (_caso, pac, celular, esperado) => {
    expect(quemResponde(pac, responsaveis, celular)).toEqual(esperado);
  });
});

describe("rotuloDaNota", () => {
  it.each<[Nota, string]>([
    [5, "5 estrelas: Muito boa"],
    [1, "1 estrela: Muito ruim"],
  ])("nota %i", (nota, rotulo) => {
    expect(rotuloDaNota(nota)).toBe(rotulo);
  });
});

describe("consultaParaAvaliar", () => {
  const segunda30 = consulta("seg30", new Date("2026-11-30T13:50:00Z"));
  const quinta03 = consulta("qui03", new Date("2026-12-03T17:50:00Z")); // terminou às 14h50
  const ontem = new Date("2026-12-02T18:00:00Z");

  it("segura a frequência depois de uma resposta na semana", () => {
    const respostas = [respostaEm("seg30", "2026-11-30T14:00:00Z")];
    expect(consultaParaAvaliar([segunda30, quinta03], respostas, AGORA)).toBeNull();
  });

  it("volta a perguntar na segunda seguinte", () => {
    const segunda07 = consulta("seg07", new Date("2026-12-07T13:50:00Z"));
    const respostas = [respostaEm("seg30", "2026-11-30T14:00:00Z")];
    const agora = new Date("2026-12-07T21:00:00Z");
    expect(consultaParaAvaliar([segunda30, quinta03, segunda07], respostas, agora)?.id).toBe("seg07");
  });

  it("escolhe a consulta que terminou por último", () => {
    expect(consultaParaAvaliar([segunda30, quinta03], [], AGORA)?.id).toBe("qui03");
  });

  it.each([
    ["terminou há 8 dias", consulta("c", somarMinutos(AGORA, -8 * MINUTOS_POR_DIA)), null],
    ["terminou há 6 dias e 23 h", consulta("c", somarMinutos(AGORA, -(6 * 24 + 23) * 60)), "c"],
    ["ainda não terminou", consulta("c", new Date("2026-12-03T19:00:00Z")), null],
    ["faltou", consulta("c", ontem, { status: "FALTOU" }), null],
    ["cancelada", consulta("c", ontem, { status: "CANCELADA" }), null],
    ["agendada que já terminou", consulta("c", ontem, { status: "AGENDADA" }), "c"],
    ["paciente disse que não vai", consulta("c", ontem, { patientResponse: "NAO_VAI" }), null],
  ])("%s", (_caso, candidata, esperado) => {
    expect(consultaParaAvaliar([candidata], [], AGORA)?.id ?? null).toBe(esperado);
  });

  it("não pergunta de uma consulta mais antiga quando há resposta recente", () => {
    const recente = consulta("recente", ontem);
    const antiga = consulta("antiga", somarMinutos(AGORA, -4 * MINUTOS_POR_DIA));
    const respostas = [respostaEm("recente", "2026-12-02T19:00:00Z")];
    expect(consultaParaAvaliar([recente, antiga], respostas, AGORA)).toBeNull();
  });

  it("conta a dispensa como resposta", () => {
    const antiga = consulta("antiga", somarMinutos(AGORA, -3 * MINUTOS_POR_DIA));
    expect(consultaParaAvaliar([antiga], [respostaEm("outra", "2026-12-02T12:00:00Z")], AGORA)).toBeNull();
  });
});

describe("normalizarComentario", () => {
  it.each([
    ["  oi  ", "oi"],
    ["   ", null],
    ["a\r\nb", "a\nb"],
  ])("%j", (entrada, esperado) => {
    expect(normalizarComentario(entrada)).toBe(esperado);
  });

  it("conta quebras de linha como um caractere", () => {
    expect(normalizarComentario("a\r\n".repeat(250).concat("b"))?.length).toBe(501);
    expect(normalizarComentario("a\r\n".repeat(250))?.length).toBe(499);
  });
});

describe("limiteDosComentariosAntigos", () => {
  it("volta 12 meses de calendário, em UTC", () => {
    expect(limiteDosComentariosAntigos(new Date("2026-11-29T12:00:00Z"))).toEqual(new Date("2025-11-29T12:00:00Z"));
  });
});
