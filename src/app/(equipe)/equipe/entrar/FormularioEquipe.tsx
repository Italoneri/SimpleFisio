"use client";

import { useActionState } from "react";
import { Botao } from "@/components/Botao";
import { Campo, MensagemFormulario } from "@/components/Campo";
import { entrarEquipe } from "@/features/auth/actions";
import type { EstadoFormulario } from "@/lib/formulario";

const ESTADO_INICIAL: EstadoFormulario = {};

export function FormularioEquipe() {
  const [estado, acao, enviando] = useActionState(entrarEquipe, ESTADO_INICIAL);

  return (
    <form action={acao} className="flex flex-col gap-5" noValidate>
      <Campo name="email" rotulo="E-mail" type="email" autoComplete="username" required />
      <Campo name="senha" rotulo="Senha" type="password" autoComplete="current-password" required />
      <MensagemFormulario erro={estado.erro} />
      <Botao disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</Botao>
    </form>
  );
}
