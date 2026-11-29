"use client";

import { useEffect, useRef, useState } from "react";
import { classesBotaoPequeno } from "@/components/Botao";
import { Campo } from "@/components/Campo";
import { CampoTelefone } from "@/components/CampoTelefone";
import { MAX_RESPONSAVEIS } from "@/features/pacientes/limiteDeResponsaveis";

export function ResponsaveisDoCadastro() {
  const proximoId = useRef(1);
  const camposDoNome = useRef(new Map<number, HTMLInputElement>());
  // Linha que recebe o foco depois de acrescentar ou tirar: o botão clicado some ou fica para trás.
  const linhaParaFocar = useRef<number | null>(null);
  const [linhas, setLinhas] = useState<number[]>([0]);

  useEffect(() => {
    if (linhaParaFocar.current === null) return;
    camposDoNome.current.get(linhaParaFocar.current)?.focus();
    linhaParaFocar.current = null;
  }, [linhas]);

  function acrescentar(): void {
    const id = proximoId.current++;
    linhaParaFocar.current = id;
    setLinhas([...linhas, id]);
  }

  function tirar(id: number): void {
    const posicao = linhas.indexOf(id);
    const restantes = linhas.filter((atual) => atual !== id);
    linhaParaFocar.current = restantes[posicao] ?? restantes[posicao - 1] ?? null;
    setLinhas(restantes);
  }

  function guardarCampoDoNome(id: number, campo: HTMLInputElement | null): (() => void) | undefined {
    if (!campo) return undefined;
    camposDoNome.current.set(id, campo);
    return () => camposDoNome.current.delete(id);
  }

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
            ref={(campo) => guardarCampoDoNome(id, campo)}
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
