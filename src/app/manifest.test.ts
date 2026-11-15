import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";

describe("manifest do aplicativo", () => {
  const dados = manifest();
  const icones = dados.icons ?? [];

  it("abre como aplicativo, em português, na tela de início do paciente", () => {
    expect(dados).toMatchObject({ display: "standalone", start_url: "/inicio", lang: "pt-BR" });
  });

  it.each([
    ["192x192", "any"],
    ["512x512", "any"],
    ["512x512", "maskable"],
  ])("traz ícone %s (%s)", (sizes, purpose) => {
    expect(icones).toContainEqual(expect.objectContaining({ sizes, purpose, type: "image/png" }));
  });

  it("aponta só para ícones que existem em public/", () => {
    const ausentes = icones.filter((icone) => !existsSync(`public${icone.src}`)).map((icone) => icone.src);

    expect(icones.length).toBeGreaterThan(0);
    expect(ausentes).toEqual([]);
  });
});
