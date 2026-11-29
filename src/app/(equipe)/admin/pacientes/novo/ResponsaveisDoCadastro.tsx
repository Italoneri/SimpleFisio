"use client";

import { useEffect, useRef, useState } from "react";
import { classesBotaoPequeno } from "@/components/Botao";
import { Campo } from "@/components/Campo";
import { CampoTelefone } from "@/components/CampoTelefone";
import { MAX_RESPONSAVEIS } from "@/features/pacientes/limiteDeResponsaveis";

export function ResponsaveisDoCadastro() {
  const proximoId = useRef(1);
  const ultimoNome = useRef<HTMLInputElement>(null);
  const [linhas, setLinhas] = useState<number[]>([0]);
  const quantidadeAnterior = useRef(linhas.length);

  useEffect(() => {
    if (linhas.length > quantidadeAnterior.current) ultimoNome.current?.focus();
    quantidadeAnterior.current = linhas.length;
  }, [linhas.length]);

  const acrescentar = () => setLinhas((atuais) => [...atuais, proximoId.current++]);
  const tirar = (id: number) => setLinhas((atuais) => atuais.filter((atual) => atual !== id));

  return (
    <fieldset className="flex flex-col gap-4 rounded-xl border-2 border-borda p-4">
      <legend className="px-2 text-lg font-bold">Responsáveis (opcional)</legend>
      <p>
        Familiar ou cuidador que vê as consultas e recebe os avisos do paciente. Cadastre o responsável só com a
        autorização do paciente ou do responsável legal.
      </p>
      {linhas.map((id, i) => (
        <div key={id} className="flex flex-col gap-3 border-t-2 border-borda pt-3 first-of-type:border-t-0 first-of-type:pt-0">
          <Campo
            ref={i === linhas.length - 1 ? ultimoNome : undefined}
            name={`responsavelNome${i + 1}`}
            rotulo={`Nome do responsável ${i + 1}`}
            autoComplete="off"
          />
          <CampoTelefone name={`responsavelTelefone${i + 1}`} rotulo={`Celular do responsável ${i + 1}`} obrigatorio={false} />
          {i >= 1 ? (
            <button type="button" onClick={() => tirar(id)} className={classesBotaoPequeno("secundario")}>
              Tirar o responsável {i + 1}
            </button>
          ) : null}
        </div>
      ))}
      {linhas.length < MAX_RESPONSAVEIS ? (
        <button type="button" onClick={acrescentar} className={classesBotaoPequeno("secundario")}>
          Novo responsável
        </button>
      ) : null}
    </fieldset>
  );
}
