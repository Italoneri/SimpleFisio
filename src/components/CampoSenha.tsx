"use client";

import { useState } from "react";
import { Campo } from "./Campo";

type CampoSenhaProps = {
  name: string;
  rotulo: string;
  ajuda?: string;
  autoComplete: "new-password" | "current-password";
};

/** Campo de senha com o botão de olho que mostra o que foi digitado. */
export function CampoSenha({ name, rotulo, ajuda, autoComplete }: CampoSenhaProps) {
  const [visivel, setVisivel] = useState(false);

  return (
    <Campo
      name={name}
      rotulo={rotulo}
      ajuda={ajuda}
      type={visivel ? "text" : "password"}
      autoComplete={autoComplete}
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      required
      acessorio={
        <button
          type="button"
          onClick={() => setVisivel((atual) => !atual)}
          aria-label="Mostrar senha"
          aria-pressed={visivel}
          aria-controls={name}
          className="absolute inset-y-0 right-0 flex w-14 items-center justify-center rounded-r-xl text-texto-suave hover:text-texto"
        >
          {visivel ? <OlhoRiscado /> : <Olho />}
        </button>
      }
    />
  );
}

function Olho() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function OlhoRiscado() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-2.6 3.6" />
      <path d="M6.6 6.6C3.7 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" />
      <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="m2 2 20 20" />
    </svg>
  );
}
