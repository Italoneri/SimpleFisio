"use client";

import { useActionState, type ReactNode } from "react";
import type { AcaoDeFormulario, EstadoFormulario } from "@/lib/formulario";
import { classesBotao, classesBotaoPequeno, type VarianteBotao } from "./Botao";
import { MensagemFormulario } from "./Campo";

const ESTADO_INICIAL: EstadoFormulario = {};

type FormularioDeAcaoProps = {
  acao: AcaoDeFormulario;
  rotuloDoBotao: string;
  rotuloEnviando?: string;
  variante?: VarianteBotao;
  /** Botão menor, para tabelas do painel da equipe. Nunca use na área do paciente. */
  compacto?: boolean;
  className?: string;
  children?: ReactNode;
};

/** Formulário ligado a uma Server Action, com a mensagem de erro ou de confirmação que ela devolver. */
export function FormularioDeAcao({
  acao,
  rotuloDoBotao,
  rotuloEnviando = "Enviando…",
  variante = "primario",
  compacto = false,
  className = "flex flex-col gap-4",
  children,
}: FormularioDeAcaoProps) {
  const [estado, enviar, enviando] = useActionState(acao, ESTADO_INICIAL);
  const classes = compacto ? classesBotaoPequeno(variante) : classesBotao(variante);

  return (
    <form action={enviar} className={className} noValidate>
      {children}
      <MensagemFormulario erro={estado.erro} aviso={estado.aviso} />
      <button type="submit" disabled={enviando} className={classes}>
        {enviando ? rotuloEnviando : rotuloDoBotao}
      </button>
    </form>
  );
}
