"use client";

import { useSyncExternalStore } from "react";

const TAMANHOS = ["normal", "grande", "maior"] as const;
type Tamanho = (typeof TAMANHOS)[number];

const CHAVE = "sf-letra";
const EVENTO = "sf-letra-mudou";

const ROTULO_DO_PROXIMO: Record<Tamanho, string> = {
  normal: "Aumentar letra",
  grande: "Aumentar mais a letra",
  maior: "Voltar letra ao normal",
};

function lerTamanho(): Tamanho {
  const atual = document.documentElement.dataset.letra;
  return TAMANHOS.find((t) => t === atual) ?? "normal";
}

function aplicar(tamanho: Tamanho): void {
  if (tamanho === "normal") delete document.documentElement.dataset.letra;
  else document.documentElement.dataset.letra = tamanho;
  try {
    localStorage.setItem(CHAVE, tamanho);
  } catch {
    // Navegação privada pode bloquear o armazenamento; a letra muda mesmo assim, só não é lembrada.
  }
  window.dispatchEvent(new Event(EVENTO));
}

function assinar(aoMudar: () => void): () => void {
  window.addEventListener(EVENTO, aoMudar);
  return () => window.removeEventListener(EVENTO, aoMudar);
}

const tamanhoNoServidor = (): Tamanho => "normal";

export function AumentarLetra() {
  const tamanho = useSyncExternalStore(assinar, lerTamanho, tamanhoNoServidor);

  function alternar(): void {
    const proximo = TAMANHOS[(TAMANHOS.indexOf(tamanho) + 1) % TAMANHOS.length];
    aplicar(proximo);
  }

  return (
    <button
      type="button"
      onClick={alternar}
      className="inline-flex min-h-14 items-center rounded-xl border-2 border-borda bg-superficie px-4 py-2 text-base font-bold text-texto"
    >
      <span aria-hidden="true" className="mr-2 text-xl leading-none">
        A+
      </span>
      {ROTULO_DO_PROXIMO[tamanho]}
    </button>
  );
}
