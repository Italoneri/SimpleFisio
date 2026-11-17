"use client";

import { useActionState } from "react";
import { Botao } from "@/components/Botao";
import { Campo, MensagemFormulario } from "@/components/Campo";
import { conferirCodigo, reenviarCodigo } from "@/features/auth/actions";
import type { EstadoFormulario } from "@/lib/formulario";

const ESTADO_INICIAL: EstadoFormulario = {};

/** De onde vem o código: pedido por SMS nesta tela ou entregue antes pela clínica. */
export type OrigemDoCodigo = "sms" | "clinica";

const AJUDA: Record<OrigemDoCodigo, string> = {
  sms: "O código por SMS vale por 10 minutos.",
  clinica: "O código da clínica vale por 24 horas.",
};

export function FormularioCodigo({ origem }: { origem: OrigemDoCodigo }) {
  const [estado, conferir, conferindo] = useActionState(conferirCodigo, ESTADO_INICIAL);
  const [reenvio, reenviar, reenviando] = useActionState(reenviarCodigo, ESTADO_INICIAL);

  return (
    <div className="flex flex-col gap-6">
      <form action={conferir} className="flex flex-col gap-5" noValidate>
        <Campo
          name="codigo"
          rotulo="Código de 6 números"
          ajuda={AJUDA[origem]}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          required
          className="text-center text-3xl tracking-widest"
        />
        <MensagemFormulario erro={estado.erro} />
        <Botao disabled={conferindo}>{conferindo ? "Conferindo…" : "Entrar"}</Botao>
      </form>

      {origem === "sms" ? (
        <form action={reenviar} className="flex flex-col gap-3">
          <p className="text-lg">Não chegou? Confira o número ou ligue para a clínica.</p>
          <MensagemFormulario erro={reenvio.erro} aviso={reenvio.aviso} />
          <Botao variante="secundario" disabled={reenviando}>
            {reenviando ? "Enviando…" : "Enviar novo código"}
          </Botao>
        </form>
      ) : (
        <p className="text-lg">Não tem o código ou ele venceu? Peça um novo à clínica.</p>
      )}
    </div>
  );
}
