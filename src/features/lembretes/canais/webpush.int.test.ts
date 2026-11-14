import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { criarPaciente, resetDb } from "@/test/db";
import { SmsChannel } from "./sms";
import type { NotificationChannel } from "./tipos";
import { WebPushChannel, type EnviarPush } from "./webpush";
import { WhatsAppChannel } from "./whatsapp";

const MENSAGEM = { title: "Clínica Teste", body: "Olá, Maria." };

class ErroDoServicoDePush extends Error {
  constructor(readonly statusCode: number) {
    super(`push respondeu ${statusCode}`);
  }
}

describe("WebPushChannel", () => {
  let patientId: string;
  let destinatario: { patientId: string; phone: string };

  beforeEach(async () => {
    await resetDb();
    patientId = (await criarPaciente("Maria", "+5562900000001")).id;
    destinatario = { patientId, phone: "+5562900000001" };
  });

  const inscrever = (endpoint: string) =>
    db.pushSubscription.create({ data: { patientId, endpoint, p256dh: "chave", auth: "segredo" } });

  it("envia para todos os aparelhos do paciente", async () => {
    await inscrever("https://push.example/a");
    await inscrever("https://push.example/b");
    const recebidos: string[] = [];
    const enviar: EnviarPush = async (inscricao, payload) => {
      recebidos.push(`${inscricao.endpoint} ${payload}`);
    };

    const resultado = await new WebPushChannel(enviar).send(MENSAGEM, destinatario);

    expect(resultado).toEqual({ status: "sent" });
    expect(recebidos.sort()).toEqual([
      `https://push.example/a ${JSON.stringify(MENSAGEM)}`,
      `https://push.example/b ${JSON.stringify(MENSAGEM)}`,
    ]);
  });

  it("devolve no_destination quando o paciente não ativou as notificações", async () => {
    const resultado = await new WebPushChannel(async () => undefined).send(MENSAGEM, destinatario);

    expect(resultado).toEqual({ status: "no_destination" });
  });

  it.each([404, 410])("apaga a inscrição quando o serviço responde %i", async (statusCode) => {
    await inscrever("https://push.example/vencida");
    const enviar: EnviarPush = () => Promise.reject(new ErroDoServicoDePush(statusCode));

    const resultado = await new WebPushChannel(enviar).send(MENSAGEM, destinatario);

    expect(resultado).toEqual({ status: "no_destination" });
    expect(await db.pushSubscription.count()).toBe(0);
  });

  it("conta como enviado se pelo menos um aparelho recebeu", async () => {
    await inscrever("https://push.example/vencida");
    await inscrever("https://push.example/boa");
    const enviar: EnviarPush = (inscricao) =>
      inscricao.endpoint.endsWith("vencida") ? Promise.reject(new ErroDoServicoDePush(410)) : Promise.resolve();

    expect(await new WebPushChannel(enviar).send(MENSAGEM, destinatario)).toEqual({ status: "sent" });
    expect(await db.pushSubscription.count()).toBe(1);
  });

  it("pede nova tentativa quando o serviço está fora do ar, sem apagar a inscrição", async () => {
    await inscrever("https://push.example/a");
    const enviar: EnviarPush = () => Promise.reject(new ErroDoServicoDePush(503));

    const resultado = await new WebPushChannel(enviar).send(MENSAGEM, destinatario);

    expect(resultado).toMatchObject({ status: "failed", retryable: true });
    expect(await db.pushSubscription.count()).toBe(1);
  });
});

describe("canais ainda não implementados", () => {
  const stubs: NotificationChannel[] = [new SmsChannel(), new WhatsAppChannel()];

  it.each(stubs)("$name falha de forma definitiva e explica por quê", async (canal) => {
    const resultado = await canal.send(MENSAGEM, { patientId: "x", phone: "+5562900000001" });

    expect(resultado).toMatchObject({ status: "failed", retryable: false });
    expect(resultado.status === "failed" && resultado.error).toContain("não configurado");
  });
});
