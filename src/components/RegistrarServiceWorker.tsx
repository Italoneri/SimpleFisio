"use client";

import { useEffect } from "react";

/** Liga o service worker (public/sw.js): tela de "sem internet" e recebimento dos lembretes. */
export function RegistrarServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch((erro: unknown) => console.warn("sw.registrar", erro));
  }, []);

  return null;
}
