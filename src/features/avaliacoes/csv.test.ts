import { describe, expect, it } from "vitest";
import { CABECALHO_DO_CSV, celulaDoCsv, montarCsv, type LinhaDoCsv } from "./csv";

describe("celulaDoCsv", () => {
  const casos: [string, string, string][] = [
    ["poeEmAspas", "ok", '"ok"'],
    ["dobraAspas", 'diz "oi"', '"diz ""oi"""'],
    ["guardaSeparador", "a;b", '"a;b"'],
    ["mantemQuebraDeLinha", "linha1\nlinha2", '"linha1\nlinha2"'],
    ["protegeIgual", "=SOMA(A1)", `"'=SOMA(A1)"`],
    ["protegeMais", "+1", `"'+1"`],
    ["protegeMenos", "-1", `"'-1"`],
    ["protegeArroba", "@cmd", `"'@cmd"`],
    ["protegeTab", "\tx", `"'\tx"`],
    ["protegeRetorno", "\rx", `"'\rx"`],
    ["naoProtegeNoMeio", "a=b", '"a=b"'],
  ];
  it.each(casos)("%s", (_nome, entrada, esperado) => {
    expect(celulaDoCsv(entrada)).toBe(esperado);
  });
});

describe("montarCsv", () => {
  const linha: LinhaDoCsv = {
    startsAt: new Date("2026-11-20T17:30:00Z"),
    respondent: "PACIENTE",
    nota: 5,
    temas: ["HORARIO_E_ESPERA", "RECEPCAO"],
    comentario: "Demorou",
    pediuContato: true,
    status: "REALIZADA",
  };

  it("comecaComBomECabecalho", () => {
    const csv = montarCsv([linha]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.slice(1).split("\r\n")[0]).toBe(CABECALHO_DO_CSV.map((c) => `"${c}"`).join(";"));
  });

  it("escreveALinha", () => {
    const [, dados] = montarCsv([linha]).split("\r\n");
    expect(dados).toBe(
      ['"20/11/2026"', '"14:30"', '"Paciente"', '"5"', '"Horário e espera | Recepção"', '"Demorou"', '"Sim"', '"Realizada"'].join(";"),
    );
  });

  it("deixaCelulaVaziaSemComentario", () => {
    const [, dados] = montarCsv([{ ...linha, comentario: null, pediuContato: false, respondent: "RESPONSAVEL", temas: [] }]).split("\r\n");
    expect(dados).toBe(['"20/11/2026"', '"14:30"', '"Responsável"', '"5"', '""', '""', '"Não"', '"Realizada"'].join(";"));
  });
});
