"use client";

import { useEffect, useState } from "react";

function mensagemDoContador(restantes: number): string {
  if (restantes <= 0) return "Não cabem mais letras.";
  return restantes === 1 ? "Ainda cabe 1 letra." : `Ainda cabem ${restantes} letras.`;
}

/** Só aparece com JavaScript; sem ele, o limite fica por conta do `maxLength` do campo. */
export function ContadorDeLetras({ idDoCampo, limite }: { idDoCampo: string; limite: number }) {
  const [escritas, setEscritas] = useState<number | null>(null);

  useEffect(() => {
    const campo = document.getElementById(idDoCampo);
    if (!(campo instanceof HTMLTextAreaElement)) return;
    const atualizar = () => setEscritas(campo.value.length);
    atualizar();
    campo.addEventListener("input", atualizar);
    return () => campo.removeEventListener("input", atualizar);
  }, [idDoCampo]);

  if (escritas === null) return null;
  return (
    <p aria-live="polite" className="text-base text-texto-suave">
      {mensagemDoContador(limite - escritas)}
    </p>
  );
}
