import type { ReactNode } from "react";

/**
 * Área com rolagem lateral para tabelas largas em telas estreitas.
 * - `relative` mantém dentro da área os textos só para leitor de tela (senão a página inteira alarga).
 * - `tabIndex` e o rótulo deixam quem usa teclado rolar a tabela (WCAG 2.1.1).
 */
export function AreaRolavel({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div role="region" aria-label={rotulo} tabIndex={0} className="relative overflow-x-auto">
      {children}
    </div>
  );
}
