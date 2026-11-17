"use client";

import { useActionState } from "react";
import { Botao } from "@/components/Botao";
import { MensagemFormulario } from "@/components/Campo";
import { CampoTelefone } from "@/components/CampoTelefone";
import { informarCodigoDaClinica, pedirCodigo } from "@/features/auth/actions";
import type { EstadoFormulario } from "@/lib/formulario";

const ESTADO_INICIAL: EstadoFormulario = {};

export function FormularioTelefone() {
  const [estado, acao, enviando] = useActionState(pedirCodigo, ESTADO_INICIAL);
  const [daClinica, comCodigoDaClinica, abrindo] = useActionState(informarCodigoDaClinica, ESTADO_INICIAL);
  const ocupado = enviando || abrindo;

  return (
    <form action={acao} className="flex flex-col gap-5" noValidate>
      <CampoTelefone />
      <MensagemFormulario erro={estado.erro ?? daClinica.erro} />
      <Botao disabled={ocupado}>{enviando ? "Enviando…" : "Receber código por SMS"}</Botao>
      <Botao variante="secundario" formAction={comCodigoDaClinica} disabled={ocupado}>
        {abrindo ? "Abrindo…" : "Já tenho um código da clínica"}
      </Botao>
    </form>
  );
}
