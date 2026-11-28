const ROTA_DE_INSCRICAO = "/api/push/inscricao";
const TIMEOUT_MS = 10_000;

/** Guarda a inscrição do aparelho para todas as pessoas que o celular da sessão alcança. */
export async function guardarNoServidor(inscricao: PushSubscription): Promise<boolean> {
  const resposta = await fetch(ROTA_DE_INSCRICAO, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(inscricao.toJSON()),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return resposta.ok;
}

/** A inscrição que o navegador já tem, sem pedir permissão. Nula se os lembretes não foram ativados. */
export async function inscricaoAtual(): Promise<PushSubscription | null> {
  const temSuporte = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!temSuporte || Notification.permission !== "granted") return null;
  const registro = await navigator.serviceWorker.getRegistration();
  return (await registro?.pushManager.getSubscription()) ?? null;
}
