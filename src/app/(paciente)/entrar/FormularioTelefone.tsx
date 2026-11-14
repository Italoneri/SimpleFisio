"use client";

import { useActionState } from "react";
import { Botao } from "@/components/Botao";
import { MensagemFormulario } from "@/components/Campo";
import { CampoTelefone } from "@/components/CampoTelefone";
import { pedirCodigo, type EstadoFormulario } from "@/features/auth/actions";

const ESTADO_INICIAL: EstadoFormulario = {};

export function FormularioTelefone() {
  const [estado, acao, enviando] = useActionState(pedirCodigo, ESTADO_INICIAL);

  return (
    <form action={acao} className="flex flex-col gap-5" noValidate>
      <CampoTelefone />
      <MensagemFormulario erro={estado.erro} />
      <Botao disabled={enviando}>{enviando ? "Enviando…" : "Receber código"}</Botao>
    </form>
  );
}
