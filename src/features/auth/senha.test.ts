import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./senha";

describe("senha", () => {
  it("confere a senha certa contra o hash", async () => {
    const hash = await hashPassword("uma senha longa");

    expect(await verifyPassword(hash, "uma senha longa")).toBe(true);
  });

  it("recusa a senha errada", async () => {
    const hash = await hashPassword("uma senha longa");

    expect(await verifyPassword(hash, "outra senha")).toBe(false);
  });

  it("gera hash argon2id que não contém a senha", async () => {
    const hash = await hashPassword("uma senha longa");

    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(hash).not.toContain("uma senha longa");
  });

  it("devolve falso, sem lançar erro, quando o hash guardado é inválido", async () => {
    expect(await verifyPassword("não é um hash", "qualquer")).toBe(false);
  });
});
