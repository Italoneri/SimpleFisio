import { beforeEach, describe, expect, it, vi } from "vitest";
import { executarJob } from "@/features/lembretes/job";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { criarAdmin, criarConfiguracoes, criarPaciente, resetDb } from "@/test/db";
import { GET, POST } from "./route";

// executarJob é a fronteira externa da rota (envia notificações): só falha quando o teste manda.
vi.mock("@/features/lembretes/job", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/features/lembretes/job")>();
  return { ...original, executarJob: vi.fn(original.executarJob) };
});

const URL_DO_CRON = "http://localhost/api/cron/lembretes";

const pedido = (authorization?: string, method = "GET"): Request =>
  new Request(URL_DO_CRON, { method, headers: authorization ? { authorization } : {} });

describe("rota de cron dos lembretes", () => {
  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
  });

  it.each([
    ["sem cabeçalho", undefined],
    ["com segredo errado", "Bearer errado"],
    ["com o segredo sem o prefixo Bearer", env.CRON_SECRET],
    ["com segredo de mesmo tamanho, mas diferente", `Bearer ${"x".repeat(env.CRON_SECRET.length)}`],
  ])("responde 401 %s", async (_caso, authorization) => {
    const resposta = await GET(pedido(authorization));

    expect(resposta.status).toBe(401);
    expect(await resposta.json()).toEqual({ erro: "não autorizado" });
  });

  it("roda o job e devolve o resumo com o segredo certo", async () => {
    const resposta = await GET(pedido(`Bearer ${env.CRON_SECRET}`));

    expect(resposta.status).toBe(200);
    expect(await resposta.json()).toEqual({ enviados: 0, semDestino: 0, falhas: 0, ignorados: 0, comentariosApagados: 0 });
  });

  it("apaga comentários antigos mesmo quando o job dos lembretes falha", async () => {
    const paciente = await criarPaciente("Maria", "+5562900000001");
    const admin = await criarAdmin();
    const consulta = await db.appointment.create({
      data: {
        patientId: paciente.id,
        startsAt: new Date("2024-01-10T12:00:00Z"),
        endsAt: new Date("2024-01-10T12:50:00Z"),
        createdById: admin.id,
      },
    });
    const feedback = await db.appointmentFeedback.create({
      data: {
        appointmentId: consulta.id,
        patientId: paciente.id,
        respondent: "PACIENTE",
        respondentKey: "paciente",
        rating: 2,
        comment: "texto antigo",
        createdAt: new Date("2024-01-11T12:00:00Z"),
      },
    });
    vi.mocked(executarJob).mockRejectedValueOnce(new Error("provedor fora do ar"));

    const resposta = await GET(pedido(`Bearer ${env.CRON_SECRET}`));

    expect(resposta.status).toBe(500);
    expect(await resposta.json()).toEqual({ erro: "falha ao rodar o job" });
    expect(await db.appointmentFeedback.findUniqueOrThrow({ where: { id: feedback.id } })).toMatchObject({ comment: null });
  });

  it("aceita POST, para agendadores que não fazem GET", async () => {
    const resposta = await POST(pedido(`Bearer ${env.CRON_SECRET}`, "POST"));

    expect(resposta.status).toBe(200);
  });

  it("não guarda a resposta em cache", async () => {
    const resposta = await GET(pedido(`Bearer ${env.CRON_SECRET}`));

    expect(resposta.headers.get("cache-control")).toBe("no-store");
  });
});
