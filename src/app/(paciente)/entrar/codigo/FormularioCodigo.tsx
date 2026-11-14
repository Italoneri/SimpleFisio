"use client";

import { useActionState } from "react";
import { Botao } from "@/components/Botao";
import { Campo, MensagemFormulario } from "@/components/Campo";
import { conferirCodigo, reenviarCodigo } from "@/features/auth/actions";
import type { EstadoFormulario } from "@/lib/formulario";

const ESTADO_INICIAL: EstadoFormulario = {};

export function FormularioCodigo() {
  const [estado, conferir, conferindo] = useActionState(conferirCodigo, ESTADO_INICIAL);
  const [reenvio, reenviar, reenviando] = useActionState(reenviarCodigo, ESTADO_INICIAL);

  return (
    <div className="flex flex-col gap-6">
      <form action={conferir} className="flex flex-col gap-5" noValidate>
        <Campo
          name="codigo"
          rotulo="Código de 6 números"
          ajuda="O código vale por 10 minutos."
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

      <form action={reenviar} className="flex flex-col gap-3">
        <p className="text-lg">Não chegou? Confira o número ou ligue para a clínica.</p>
        <MensagemFormulario erro={reenvio.erro} aviso={reenvio.aviso} />
        <Botao variante="secundario" disabled={reenviando}>
          {reenviando ? "Enviando…" : "Enviar novo código"}
        </Botao>
      </form>
    </div>
  );
}
