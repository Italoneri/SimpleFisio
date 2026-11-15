import { z } from "zod";
import { db } from "@/lib/db";

// O servidor faz um POST para o endpoint guardado a cada lembrete. Aceitar qualquer endereço
// deixaria um paciente apontar o servidor para a rede interna (SSRF); por isso só entram
// os serviços de push dos navegadores.
const SERVICOS_DE_PUSH = [
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
] as const;

function ehServicoDePush(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname } = new URL(endpoint);
  if (protocol !== "https:") return false;
  return SERVICOS_DE_PUSH.some((servico) => hostname === servico || hostname.endsWith(`.${servico}`));
}

/** Formato de `PushSubscription.toJSON()` do navegador; campos fora da lista são descartados. */
export const esquemaDaInscricao = z.object({
  endpoint: z.string().max(2048).refine(ehServicoDePush),
  keys: z.object({
    p256dh: z.string().min(1).max(256),
    auth: z.string().min(1).max(128),
  }),
});

export type InscricaoDoNavegador = z.infer<typeof esquemaDaInscricao>;

/** Idempotente: o mesmo aparelho inscrito de novo só atualiza as chaves. */
export async function salvarInscricao(patientId: string, inscricao: InscricaoDoNavegador): Promise<void> {
  const { endpoint, keys } = inscricao;
  await db.pushSubscription.upsert({
    where: { patientId_endpoint: { patientId, endpoint } },
    create: { patientId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
    update: { p256dh: keys.p256dh, auth: keys.auth },
  });
}
