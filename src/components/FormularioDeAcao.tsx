"use client";

import { useActionState, useState, type ReactNode } from "react";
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
  /** Esvazia os campos quando a ação devolve um aviso. A mensagem continua na tela. */
  limparAoConcluir?: boolean;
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
  limparAoConcluir = false,
  children,
}: FormularioDeAcaoProps) {
  // A Server Action vai direto para o useActionState: embrulhada numa função do cliente, o
  // formulário deixaria de funcionar sem JavaScript.
  const [estado, enviar, enviando] = useActionState(acao, ESTADO_INICIAL);
  const [versao, setVersao] = useState(0);
  const [estadoAnterior, setEstadoAnterior] = useState(estado);
  if (estado !== estadoAnterior) {
    setEstadoAnterior(estado);
    if (limparAoConcluir && estado.aviso) setVersao((atual) => atual + 1);
  }
  const classes = compacto ? classesBotaoPequeno(variante) : classesBotao(variante);

  return (
    <form action={enviar} className={className} noValidate>
      <div key={versao} className="contents">
        {children}
      </div>
      <MensagemFormulario erro={estado.erro} aviso={estado.aviso} />
      <button type="submit" disabled={enviando} className={classes}>
        {enviando ? rotuloEnviando : rotuloDoBotao}
      </button>
    </form>
  );
}
