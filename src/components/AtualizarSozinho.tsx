"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const INTERVALO_MS = 30_000;

function alguemDigitando(): boolean {
  const foco = document.activeElement;
  return foco instanceof HTMLInputElement || foco instanceof HTMLTextAreaElement || foco instanceof HTMLSelectElement;
}

/**
 * O painel busca os dados de novo a cada 30 segundos e quando a aba volta a ficar visível, para a
 * recepção ver o que o paciente fez no celular sem apertar F5. Pula a vez enquanto alguém digita.
 */
export function AtualizarSozinho() {
  const router = useRouter();

  useEffect(() => {
    function atualizar(): void {
      if (document.visibilityState !== "visible" || alguemDigitando()) return;
      router.refresh();
    }
    const intervalo = window.setInterval(atualizar, INTERVALO_MS);
    document.addEventListener("visibilitychange", atualizar);
    return () => {
      window.clearInterval(intervalo);
      document.removeEventListener("visibilitychange", atualizar);
    };
  }, [router]);

  return null;
}
