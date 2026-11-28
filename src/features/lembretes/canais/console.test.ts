import { afterEach, describe, expect, it, vi } from "vitest";
import { ConsoleChannel } from "./console";

const MENSAGEM = { title: "Clínica Teste", body: "Olá, Maria. Sua consulta é amanhã, às 14h." };
const PARA = { patientId: "p1", phone: "+5562900000001" };

describe("canal console", () => {
  afterEach(() => vi.restoreAllMocks());

  it("aceita paciente sem celular próprio e devolve o mesmo resultado", async () => {
    const saida = vi.spyOn(console, "log").mockImplementation(() => undefined);

    const resultado = await new ConsoleChannel("development").send(MENSAGEM, { patientId: "p1", phone: null });

    expect(resultado).toEqual({ status: "sent" });
    expect(saida.mock.calls.flat().join(" ")).toContain("sem celular próprio");
  });

  it("mostra o lembrete no terminal em desenvolvimento, com o telefone mascarado", async () => {
    const saida = vi.spyOn(console, "log").mockImplementation(() => undefined);

    const resultado = await new ConsoleChannel("development").send(MENSAGEM, PARA);

    expect(resultado).toEqual({ status: "sent" });
    expect(saida.mock.calls.flat().join(" ")).toContain("(62) 9****-0001");
    expect(saida.mock.calls.flat().join(" ")).not.toContain("62900000001");
  });

  it("não finge que enviou em produção, nem escreve o lembrete no log", async () => {
    const saida = vi.spyOn(console, "log").mockImplementation(() => undefined);

    const resultado = await new ConsoleChannel("production").send(MENSAGEM, PARA);

    expect(resultado).toMatchObject({ status: "failed", retryable: false });
    expect(saida).not.toHaveBeenCalled();
  });
});
