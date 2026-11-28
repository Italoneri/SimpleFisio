"use client";

import { useState } from "react";
import { mascararTelefone } from "@/lib/telefone";
import { Campo } from "./Campo";

type CampoTelefoneProps = { name?: string; id?: string; rotulo?: string; valorInicial?: string; obrigatorio?: boolean };

export function CampoTelefone({
  name = "telefone",
  id,
  rotulo = "Número do celular com DDD",
  valorInicial = "",
  obrigatorio = true,
}: CampoTelefoneProps) {
  const [valor, setValor] = useState(mascararTelefone(valorInicial));

  return (
    <Campo
      name={name}
      id={id}
      rotulo={rotulo}
      ajuda="Exemplo: (62) 99999-1234"
      type="tel"
      inputMode="numeric"
      autoComplete="tel-national"
      required={obrigatorio}
      value={valor}
      onChange={(evento) => setValor(mascararTelefone(evento.target.value))}
    />
  );
}
