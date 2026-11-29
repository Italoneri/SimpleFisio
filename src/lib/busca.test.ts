import { describe, expect, it } from "vitest";
import { escaparParaLike, normalizarParaBusca, sugestoesPorNome } from "./busca";

describe("busca sem acento", () => {
  it.each([
    ["João", "joao"],
    ["CONCEIÇÃO", "conceicao"],
    ["  Maria  ", "maria"],
    ["Maria   das  Dores", "maria das dores"],
    ["Antônia", "antonia"],
    ["", ""],
  ])("normaliza %j para %j", (entrada, esperado) => expect(normalizarParaBusca(entrada)).toBe(esperado));

  const NOMES = [{ name: "Maria da Silva" }, { name: "João Conceição" }, { name: "Antônia Pereira" }];

  it.each([
    ["silva", ["Maria da Silva"]],
    ["joao", ["João Conceição"]],
    ["CONCEI", ["João Conceição"]],
    [" pereira ", ["Antônia Pereira"]],
    ["xyz", []],
    ["", ["Maria da Silva", "João Conceição", "Antônia Pereira"]],
  ])("sugere por qualquer parte do nome: %j", (termo, esperado) =>
    expect(sugestoesPorNome(NOMES, termo, 50).itens.map((n) => n.name)).toEqual(esperado),
  );

  it("corta no limite e avisa que há mais", () =>
    expect(sugestoesPorNome(NOMES, "", 2)).toEqual({ itens: NOMES.slice(0, 2), temMais: true }));

  it.each([
    ["100%", "100\\%"],
    ["a_b", "a\\_b"],
    ["c\\d", "c\\\\d"],
    ["maria", "maria"],
  ])("escapa %j para LIKE", (entrada, esperado) => expect(escaparParaLike(entrada)).toBe(esperado));
});
