import { describe, expect, it } from "vitest";
import { somarMinutos } from "@/lib/datas";
import {
  consultaParaAvaliar,
  dentroDoPrazo,
  ehNotaBaixa,
  formatarMedia,
  lerPeriodoDasAvaliacoes,
  limiteDosComentariosAntigos,
  normalizarComentario,
  quemResponde,
  resumirAvaliacoes,
  rotuloDaNota,
  type ConsultaAvaliavel,
  type NotaDoResumo,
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

describe("dentroDoPrazo", () => {
  const ontem = new Date("2026-12-02T18:00:00Z");

  it.each([
    ["terminou há 1 hora", consulta("c", somarMinutos(AGORA, -60)), true],
    ["terminou há 7 dias e 1 minuto", consulta("c", somarMinutos(AGORA, -7 * MINUTOS_POR_DIA - 1)), false],
    ["ainda não terminou", consulta("c", new Date("2026-12-03T19:00:00Z")), false],
    ["faltou", consulta("c", ontem, { status: "FALTOU" }), false],
    ["cancelada", consulta("c", ontem, { status: "CANCELADA" }), false],
    ["paciente disse que não vai", consulta("c", ontem, { patientResponse: "NAO_VAI" }), false],
  ])("%s", (_caso, candidata, esperado) => {
    expect(dentroDoPrazo(candidata, AGORA)).toBe(esperado);
  });

  it("aceita consulta já respondida", () => {
    const respondida = consulta("c", ontem);
    expect(consultaParaAvaliar([respondida], [respostaEm("c", "2026-11-20T12:00:00Z")], AGORA)).toBeNull();
    expect(dentroDoPrazo(respondida, AGORA)).toBe(true);
  });
});

describe("ehNotaBaixa", () => {
  it.each<[Nota, boolean]>([
    [1, true],
    [2, true],
    [3, true],
    [4, false],
    [5, false],
  ])("nota %i", (nota, esperado) => {
    expect(ehNotaBaixa(nota)).toBe(esperado);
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

describe("lerPeriodoDasAvaliacoes", () => {
  const HOJE = new Date("2026-11-29T18:00:00Z"); // domingo, 15h em São Paulo

  it.each([
    ["sem parâmetros", undefined, undefined, "2026-10-31", "2026-11-29"],
    ["desde impossível", "2026-13-45", undefined, "2026-10-31", "2026-11-29"],
    ["desde com formato errado", "ontem", "2026-11-10", "2026-10-31", "2026-11-10"],
    ["desde depois de ate", "2026-11-20", "2026-11-10", "2026-11-10", "2026-11-20"],
    ["listas repetidas", ["a", "b"], ["c"], "2026-10-31", "2026-11-29"],
  ])("lê %s", (_nome, desde, ate, esperadoDesde, esperadoAte) => {
    const periodo = lerPeriodoDasAvaliacoes(desde, ate, HOJE);
    expect([periodo.desde, periodo.ate]).toEqual([esperadoDesde, esperadoAte]);
  });

  it("termina à meia-noite local depois do último dia", () => {
    const periodo = lerPeriodoDasAvaliacoes("2026-11-29", "2026-11-29", HOJE);
    expect(periodo.inicio).toEqual(new Date("2026-11-29T03:00:00Z"));
    expect(periodo.fim).toEqual(new Date("2026-11-30T03:00:00Z"));
  });
});

describe("resumirAvaliacoes", () => {
  const nota = (rating: NotaDoResumo["rating"], respondent: NotaDoResumo["respondent"], topics: NotaDoResumo["topics"] = []): NotaDoResumo => ({
    rating,
    respondent,
    topics,
  });

  it("calculaMediasEDistribuicao", () => {
    const resumo = resumirAvaliacoes([nota(5, "PACIENTE"), nota(4, "PACIENTE"), nota(3, "RESPONSAVEL")]);
    expect(resumo.total).toBe(3);
    expect(resumo.media).toBe(4);
    expect(resumo.mediaPacientes).toBe(4.5);
    expect(resumo.mediaResponsaveis).toBe(3);
    expect(resumo.distribuicao).toEqual([
      { nota: 5, quantidade: 1 },
      { nota: 4, quantidade: 1 },
      { nota: 3, quantidade: 1 },
      { nota: 2, quantidade: 0 },
      { nota: 1, quantidade: 0 },
    ]);
  });

  it("devolveMediaNulaSemNotas", () => {
    const resumo = resumirAvaliacoes([]);
    expect(resumo.media).toBeNull();
    expect(resumo.mediaPacientes).toBeNull();
    expect(resumo.mediaResponsaveis).toBeNull();
    expect(resumo.distribuicao.map((d) => d.quantidade)).toEqual([0, 0, 0, 0, 0]);
    expect(resumo.temasEmNotasBoas).toEqual([]);
    expect(resumo.temasEmNotasBaixas).toEqual([]);
  });

  it("contaTemasDoMaisMarcadoAoMenosComEmpatePelaOrdemDosTemas", () => {
    const resumo = resumirAvaliacoes([
      nota(5, "PACIENTE", ["RECEPCAO", "HORARIO_E_ESPERA"]),
      nota(4, "PACIENTE", ["RECEPCAO"]),
      nota(5, "RESPONSAVEL", ["ATENDIMENTO"]),
    ]);
    expect(resumo.temasEmNotasBoas).toEqual([
      { tema: "RECEPCAO", quantidade: 2 },
      { tema: "HORARIO_E_ESPERA", quantidade: 1 },
      { tema: "ATENDIMENTO", quantidade: 1 },
    ]);
  });

  it("separaTemasDeNotasBoasEBaixas", () => {
    const resumo = resumirAvaliacoes([
      nota(5, "PACIENTE", ["ATENDIMENTO"]),
      nota(4, "PACIENTE", ["ATENDIMENTO", "RECEPCAO"]),
      nota(3, "RESPONSAVEL", ["HORARIO_E_ESPERA"]),
      nota(1, "PACIENTE", ["HORARIO_E_ESPERA", "ATENDIMENTO"]),
    ]);
    expect(resumo.temasEmNotasBoas).toEqual([
      { tema: "ATENDIMENTO", quantidade: 2 },
      { tema: "RECEPCAO", quantidade: 1 },
    ]);
    expect(resumo.temasEmNotasBaixas).toEqual([
      { tema: "HORARIO_E_ESPERA", quantidade: 2 },
      { tema: "ATENDIMENTO", quantidade: 1 },
    ]);
  });
});

describe("formatarMedia", () => {
  it.each([
    [4.62, "4,6"],
    [4.65, "4,7"],
    [4, "4,0"],
  ])("formata %s como %s", (media, texto) => {
    expect(formatarMedia(media)).toBe(texto);
  });
});
