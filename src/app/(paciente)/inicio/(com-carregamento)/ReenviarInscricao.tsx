"use client";

import { useEffect } from "react";
import { guardarNoServidor, inscricaoAtual } from "../../notificacoes/inscricaoNoServidor";

/**
 * Reenvia, em silêncio e sem tocar em nada, a inscrição que o navegador já tem. A operação é
 * idempotente: assim um responsável cadastrado depois passa a receber os avisos na próxima abertura
 * do Início, e um endereço de push renovado pelo navegador é atualizado. Não mostra nada na tela.
 */
export function ReenviarInscricao() {
  useEffect(() => {
    inscricaoAtual()
      .then((inscricao) => (inscricao ? guardarNoServidor(inscricao) : false))
      .catch((erro: unknown) => console.error("lembretes.reenviar", erro));
  }, []);
  return null;
}
