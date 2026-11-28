import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it } from "vitest";
import { COOKIE_SESSAO, createPatientSession, createStaffSession } from "@/features/auth/sessao";
import { db } from "@/lib/db";
import { criarAdmin, criarConfiguracoes, criarPaciente, resetDb } from "@/test/db";
import { POST } from "./route";

const URL_DA_ROTA = "http://localhost/api/push/inscricao";
const ORIGEM_DO_APP = "http://localhost";
const TELEFONE = "+5562900000001";
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/aparelho-1";

const inscricao = (endpoint = ENDPOINT, p256dh = "chave-publica", auth = "segredo") => ({
  endpoint,
  expirationTime: null,
  keys: { p256dh, auth },
});

type Pedido = { token?: string; origin?: string | null; corpo?: unknown };

function pedido({ token, origin = ORIGEM_DO_APP, corpo = inscricao() }: Pedido = {}): NextRequest {
  const headers = new Headers({ "content-type": "application/json" });
  if (origin !== null) headers.set("origin", origin);
  if (token) headers.set("cookie", `${COOKIE_SESSAO}=${token}`);
  const body = typeof corpo === "string" ? corpo : JSON.stringify(corpo);
  return new NextRequest(URL_DA_ROTA, { method: "POST", headers, body });
}

async function entrarComoPaciente(nome = "Maria"): Promise<{ id: string; token: string }> {
  const paciente = await criarPaciente(nome, TELEFONE);
  const { token } = await createPatientSession(paciente.id, TELEFONE);
  return { id: paciente.id, token };
}

describe("rota de inscrição de push", () => {
  beforeEach(async () => {
    await resetDb();
    await criarConfiguracoes();
  });

  it("responde 401 sem sessão e não guarda nada", async () => {
    const resposta = await POST(pedido());

    expect(resposta.status).toBe(401);
    expect(await db.pushSubscription.count()).toBe(0);
  });

  it("responde 401 para sessão da equipe", async () => {
    const admin = await criarAdmin();
    const { token } = await createStaffSession(admin.id);

    const resposta = await POST(pedido({ token }));

    expect(resposta.status).toBe(401);
    expect(await db.pushSubscription.count()).toBe(0);
  });

  it.each([
    ["de outro site", "https://golpe.example"],
    ["de outra porta", "http://localhost:9999"],
    ["ausente", null],
    ["malformado", "nao-e-uma-origem"],
  ])("responde 403 com Origin %s, mesmo com sessão válida", async (_caso, origin) => {
    const { token } = await entrarComoPaciente();

    const resposta = await POST(pedido({ token, origin }));

    expect(resposta.status).toBe(403);
    expect(await db.pushSubscription.count()).toBe(0);
  });

  it("guarda a inscrição para o paciente da sessão", async () => {
    const { id, token } = await entrarComoPaciente();

    const resposta = await POST(pedido({ token }));

    expect(resposta.status).toBe(200);
    expect(await db.pushSubscription.findMany()).toMatchObject([
      { patientId: id, endpoint: ENDPOINT, p256dh: "chave-publica", auth: "segredo", viaPhone: TELEFONE },
    ]);
  });

  it("inscreve o aparelho do responsável para cada pessoa que ele acompanha", async () => {
    const filha = await entrarComoPaciente("Ana Filha");
    const mae = await criarPaciente("Antônia", "+5562900000002");
    const tio = await criarPaciente("Raimundo", null);
    for (const acompanhado of [mae, tio]) {
      await db.patientGuardian.create({ data: { patientId: acompanhado.id, name: "Ana Filha", phone: TELEFONE } });
    }

    const resposta = await POST(pedido({ token: filha.token }));

    expect(resposta.status).toBe(200);
    const inscricoes = await db.pushSubscription.findMany({ orderBy: { patientId: "asc" } });
    expect(inscricoes.map((i) => i.patientId).sort()).toEqual([filha.id, mae.id, tio.id].sort());
    expect(inscricoes.every((i) => i.viaPhone === TELEFONE && i.endpoint === ENDPOINT)).toBe(true);
  });

  it("aceita o Origin do endereço público quando há um proxy na frente", async () => {
    const { token } = await entrarComoPaciente();
    const comProxy = pedido({ token, origin: "https://demo.exemplo.dev" });
    comProxy.headers.set("x-forwarded-host", "demo.exemplo.dev");

    const resposta = await POST(comProxy);

    expect(resposta.status).toBe(200);
  });

  it("atualiza as chaves em vez de duplicar quando o mesmo aparelho se inscreve de novo", async () => {
    const { token } = await entrarComoPaciente();
    await POST(pedido({ token }));

    await POST(pedido({ token, corpo: inscricao(ENDPOINT, "chave-nova", "segredo-novo") }));

    expect(await db.pushSubscription.findMany()).toMatchObject([
      { endpoint: ENDPOINT, p256dh: "chave-nova", auth: "segredo-novo" },
    ]);
  });

  it("guarda o mesmo aparelho para dois pacientes do mesmo celular", async () => {
    const maria = await entrarComoPaciente("Maria");
    const jose = await entrarComoPaciente("José");

    await POST(pedido({ token: maria.token }));
    await POST(pedido({ token: jose.token }));

    const donos = (await db.pushSubscription.findMany()).map((i) => i.patientId).sort();
    expect(donos).toEqual([maria.id, jose.id].sort());
  });

  it("ignora um patientId enviado no corpo", async () => {
    const maria = await entrarComoPaciente("Maria");
    const outro = await criarPaciente("Outra pessoa", "+5562900000002");

    await POST(pedido({ token: maria.token, corpo: { ...inscricao(), patientId: outro.id } }));

    expect(await db.pushSubscription.findMany()).toMatchObject([{ patientId: maria.id }]);
  });

  it.each([
    ["sem as chaves", { endpoint: ENDPOINT }],
    ["com chave vazia", inscricao(ENDPOINT, "", "segredo")],
    ["com endpoint sem https", inscricao("http://fcm.googleapis.com/fcm/send/x")],
    ["com endpoint fora dos serviços de push conhecidos", inscricao("https://interno.exemplo/admin")],
    ["com endpoint que só imita um serviço conhecido", inscricao("https://fcm.googleapis.com.golpe.example/x")],
    ["que não é JSON", "isto não é json"],
  ])("responde 400 para corpo %s", async (_caso, corpo) => {
    const { token } = await entrarComoPaciente();

    const resposta = await POST(pedido({ token, corpo }));

    expect(resposta.status).toBe(400);
    expect(await db.pushSubscription.count()).toBe(0);
  });

  it.each([
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://web.push.apple.com/abc",
    "https://wns2-by3p.notify.windows.com/w/?token=abc",
  ])("aceita o serviço de push %s", async (endpoint) => {
    const { token } = await entrarComoPaciente();

    const resposta = await POST(pedido({ token, corpo: inscricao(endpoint) }));

    expect(resposta.status).toBe(200);
  });

  it("não guarda a resposta em cache", async () => {
    const { token } = await entrarComoPaciente();

    const resposta = await POST(pedido({ token }));

    expect(resposta.headers.get("cache-control")).toBe("no-store");
  });
});
