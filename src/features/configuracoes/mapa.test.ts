import { describe, expect, it } from "vitest";
import { lerLinkDoMapa } from "./mapa";

describe("lerLinkDoMapa", () => {
  it.each([
    ["link curto do Compartilhar", "https://maps.app.goo.gl/AbC123xyz", "https://maps.app.goo.gl/AbC123xyz"],
    ["link do navegador", "https://www.google.com/maps/place/UCB/@-15.86,-48.03,17z", "https://www.google.com/maps/place/UCB/@-15.86,-48.03,17z"],
    ["google.com.br", "https://www.google.com.br/maps/@-15.86,-48.03,17z", "https://www.google.com.br/maps/@-15.86,-48.03,17z"],
    ["maps.google.com", "https://maps.google.com/?q=-15.86,-48.03", "https://maps.google.com/?q=-15.86,-48.03"],
    ["espaços em volta", "  https://maps.app.goo.gl/AbC123xyz  ", "https://maps.app.goo.gl/AbC123xyz"],
  ])("aceita %s", (_caso, digitado, esperado) => {
    expect(lerLinkDoMapa(digitado)).toEqual({ ok: true, value: esperado });
  });

  it("deixaVazioSemLink", () => {
    expect(lerLinkDoMapa("   ")).toEqual({ ok: true, value: null });
  });

  it.each([
    ["sem https", "http://maps.app.goo.gl/AbC123xyz"],
    ["outro site", "https://exemplo.com/maps"],
    ["google fora do maps", "https://www.google.com/search?q=clinica"],
    ["domínio parecido", "https://maps.app.goo.gl.exemplo.com/x"],
    ["texto solto", "Bloco B, térreo"],
    ["javascript", "javascript:alert(1)"],
    ["longo demais", `https://maps.app.goo.gl/${"a".repeat(500)}`],
  ])("recusa %s", (_caso, digitado) => {
    expect(lerLinkDoMapa(digitado)).toEqual({ ok: false, error: "invalido" });
  });
});
