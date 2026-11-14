export const TEXTO_AVISO_SEGURANCA = "A clínica nunca pede dinheiro, Pix ou senhas por mensagem.";

/** Aviso fixo e discreto contra golpes, presente em todas as telas do paciente (RNF02). */
export function AvisoSeguranca() {
  return (
    <p className="rounded-lg border-2 border-aviso-texto bg-aviso px-4 py-3 text-base font-semibold text-aviso-texto">
      {TEXTO_AVISO_SEGURANCA}
    </p>
  );
}
