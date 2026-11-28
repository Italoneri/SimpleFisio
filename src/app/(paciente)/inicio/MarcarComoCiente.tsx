"use client";

import { useEffect } from "react";
import { marcarCienteAction } from "@/features/suspensao/actions";

/**
 * Avisa a recepção de que o paciente viu o recado da suspensão ("Ciente"), sem ele tocar em nada.
 * Roda depois de o recado aparecer na tela, e não durante a renderização, que não pode gravar.
 */
export function MarcarComoCiente() {
  useEffect(() => {
    marcarCienteAction().catch((erro: unknown) => console.error("suspensao.ciente", erro));
  }, []);
  return null;
}
