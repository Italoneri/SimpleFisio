import { describe, expect, it } from "vitest";
import { rotulosDaEscolha, tituloDaEscolha } from "./escolha";

const pessoa = (id: string, fullName: string, acompanha = false) => ({
  id,
  fullName,
  firstName: fullName.split(" ")[0],
  acompanha,
});

describe("rotulosDaEscolha", () => {
  it("mostra só o primeiro nome quando ninguém repete", () => {
    expect(rotulosDaEscolha([pessoa("1", "Maria das Dores"), pessoa("2", "José Silva")])).toEqual([
      { id: "1", rotulo: "Maria" },
      { id: "2", rotulo: "José" },
    ]);
  });

  it("mostra o nome completo só de quem tem o primeiro nome repetido", () => {
    const lista = [pessoa("1", "Maria das Dores", true), pessoa("2", "Maria Aparecida", true), pessoa("3", "José Silva")];

    expect(rotulosDaEscolha(lista)).toEqual([
      { id: "1", rotulo: "Maria das Dores — você acompanha" },
      { id: "2", rotulo: "Maria Aparecida — você acompanha" },
      { id: "3", rotulo: "José" },
    ]);
  });

  it("marca quem o número acompanha como responsável", () => {
    expect(rotulosDaEscolha([pessoa("1", "Ana Souza"), pessoa("2", "Antônia Pereira", true)])).toEqual([
      { id: "1", rotulo: "Ana" },
      { id: "2", rotulo: "Antônia — você acompanha" },
    ]);
  });
});

describe("tituloDaEscolha", () => {
  it.each([
    [[pessoa("1", "Maria"), pessoa("2", "José")], "Quem é você?"],
    [[pessoa("1", "Ana"), pessoa("2", "Antônia", true)], "De quem você quer ver as consultas?"],
  ])("escolhe o título pela lista", (lista, titulo) => {
    expect(tituloDaEscolha(lista)).toBe(titulo);
  });
});
