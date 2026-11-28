"use client";

import { useActionState } from "react";
import { Botao } from "@/components/Botao";
import { Campo, MensagemFormulario } from "@/components/Campo";
import { conferirCodigo } from "@/features/auth/actions";
import type { EstadoFormulario } from "@/lib/formulario";

const ESTADO_INICIAL: EstadoFormulario = {};

export function FormularioCodigo() {
  const [estado, conferir, conferindo] = useActionState(conferirCodigo, ESTADO_INICIAL);

  return (
    <form action={conferir} className="flex flex-col gap-5" noValidate>
      <Campo
        name="codigo"
        rotulo="Código de 6 números"
        ajuda="O código da clínica vale por 24 horas."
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
  );
}
