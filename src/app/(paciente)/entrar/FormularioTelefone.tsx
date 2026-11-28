"use client";

import { useActionState } from "react";
import { Botao } from "@/components/Botao";
import { MensagemFormulario } from "@/components/Campo";
import { CampoTelefone } from "@/components/CampoTelefone";
import { informarTelefone } from "@/features/auth/actions";
import type { EstadoFormulario } from "@/lib/formulario";

const ESTADO_INICIAL: EstadoFormulario = {};

export function FormularioTelefone() {
  const [estado, acao, enviando] = useActionState(informarTelefone, ESTADO_INICIAL);

  return (
    <form action={acao} className="flex flex-col gap-5" noValidate>
      <CampoTelefone />
      <MensagemFormulario erro={estado.erro} />
      <Botao disabled={enviando}>{enviando ? "Abrindo…" : "Continuar"}</Botao>
    </form>
  );
}
