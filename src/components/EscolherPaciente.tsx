"use client";

import { useEffect, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { sugestoesPorNome } from "@/lib/busca";
import { CLASSES_CAMPO } from "./Campo";

const MAX_SUGESTOES = 50;

type Paciente = { id: string; name: string };

const idDaOpcao = (paciente: Paciente): string => `paciente-opcao-${paciente.id}`;

/** Campo de busca de paciente por nome (combobox com lista, como no padrão APG); só vale o que foi escolhido na lista. */
export function EscolherPaciente({ pacientes }: { pacientes: readonly Paciente[] }) {
  const [texto, setTexto] = useState("");
  const [aberta, setAberta] = useState(false);
  const [indiceAtivo, setIndiceAtivo] = useState(0);
  const [escolhido, setEscolhido] = useState<Paciente | null>(null);

  const { itens, temMais } = sugestoesPorNome(pacientes, texto, MAX_SUGESTOES);
  const ativa = aberta ? itens[indiceAtivo] : undefined;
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
      if (aberta) setIndiceAtivo(Math.min(indiceAtivo + 1, itens.length - 1));
      setAberta(true);
    },
    ArrowUp: (evento) => {
      evento.preventDefault();
      setIndiceAtivo(Math.max(indiceAtivo - 1, 0));
    },
    Enter: (evento) => {
      if (!ativa) return;
      evento.preventDefault();
      escolher(ativa);
    },
    Escape: () => setAberta(false),
  };

  const mensagem = temMais && aberta
    ? "Continue digitando para ver menos nomes"
    : itens.length === 0 && texto.trim() !== ""
      ? "Nenhum paciente com esse nome"
      : "";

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
          {itens.map((paciente, indice) => (
            <li
              key={paciente.id}
              id={idDaOpcao(paciente)}
              role="option"
              aria-selected={indice === indiceAtivo}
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
