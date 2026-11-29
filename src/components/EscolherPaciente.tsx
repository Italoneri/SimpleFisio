"use client";

import { useEffect, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { sugestoesPorNome } from "@/lib/busca";
import { CLASSES_CAMPO } from "./Campo";

const MAX_SUGESTOES = 50;

type Paciente = { id: string; name: string };

const idDaOpcao = (paciente: Paciente): string => `paciente-opcao-${paciente.id}`;

type EstadoDaLista = { aberta: boolean; temMais: boolean; nenhum: boolean };

function mensagemDaLista({ aberta, temMais, nenhum }: EstadoDaLista): string {
  if (temMais && aberta) return "Continue digitando para ver menos nomes";
  if (nenhum) return "Nenhum paciente com esse nome";
  return "";
}

/** Campo de busca de paciente por nome (combobox com lista, como no padrão APG); só vale o que foi escolhido na lista. */
export function EscolherPaciente({ pacientes }: { pacientes: readonly Paciente[] }) {
  const [texto, setTexto] = useState("");
  const [aberta, setAberta] = useState(false);
  const [indiceAtivo, setIndiceAtivo] = useState(0);
  const [escolhido, setEscolhido] = useState<Paciente | null>(null);

  const { itens, temMais } = sugestoesPorNome(pacientes, texto, MAX_SUGESTOES);
  const ultimo = Math.max(itens.length - 1, 0);
  // A lista encolhe ao escolher um nome; o índice guardado pode ter ficado além do fim.
  const indice = Math.min(indiceAtivo, ultimo);
  const ativa = aberta ? itens[indice] : undefined;
  const idDaAtiva = ativa ? idDaOpcao(ativa) : undefined;

  useEffect(() => {
    if (idDaAtiva) document.getElementById(idDaAtiva)?.scrollIntoView({ block: "nearest" });
  }, [idDaAtiva]);

  function escolher(paciente: Paciente): void {
    setEscolhido(paciente);
    setTexto(paciente.name);
    setAberta(false);
  }

  function digitar(evento: ChangeEvent<HTMLInputElement>): void {
    setTexto(evento.target.value);
    setEscolhido(null);
    setIndiceAtivo(0);
    setAberta(true);
  }

  const acoesDasTeclas: Partial<Record<string, (evento: KeyboardEvent<HTMLInputElement>) => void>> = {
    ArrowDown: (evento) => {
      evento.preventDefault();
      setIndiceAtivo(aberta ? Math.min(indice + 1, ultimo) : 0);
      setAberta(true);
    },
    ArrowUp: (evento) => {
      evento.preventDefault();
      setIndiceAtivo(Math.max(indice - 1, 0));
    },
    Enter: (evento) => {
      if (!aberta) return;
      evento.preventDefault();
      if (ativa) escolher(ativa);
    },
    Escape: () => setAberta(false),
  };

  const mensagem = mensagemDaLista({ aberta, temMais, nenhum: itens.length === 0 && texto.trim() !== "" });

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="paciente" className="text-lg font-bold">
        Paciente
      </label>
      <input
        id="paciente"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={aberta}
        aria-controls="paciente-lista"
        aria-activedescendant={idDaAtiva}
        autoComplete="off"
        className={CLASSES_CAMPO}
        value={texto}
        onChange={digitar}
        onKeyDown={(evento) => acoesDasTeclas[evento.key]?.(evento)}
        onBlur={() => setAberta(false)}
      />
      <input type="hidden" name="patientId" value={escolhido?.id ?? ""} />
      <p aria-live="polite" className="text-base text-texto-suave">
        {mensagem}
      </p>
      {aberta ? (
        <ul
          id="paciente-lista"
          role="listbox"
          aria-label="Pacientes"
          className="max-h-72 overflow-y-auto rounded-xl border-2 border-borda bg-superficie"
        >
          {itens.map((paciente, posicao) => (
            <li
              key={paciente.id}
              id={idDaOpcao(paciente)}
              role="option"
              aria-selected={posicao === indice}
              onMouseDown={(evento) => evento.preventDefault()}
              onClick={() => escolher(paciente)}
              className="flex min-h-12 cursor-pointer items-center px-4 py-2 text-xl aria-selected:bg-primaria-clara aria-selected:font-bold"
            >
              {paciente.name}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
