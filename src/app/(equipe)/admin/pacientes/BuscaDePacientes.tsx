"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition, type SubmitEvent } from "react";
import { CLASSES_CAMPO } from "@/components/Campo";

const ESPERA_DA_DIGITACAO_MS = 300;

export function BuscaDePacientes({ busca, soSemLembretes }: { busca: string; soSemLembretes: boolean }) {
  const router = useRouter();
  const [procurando, iniciarTransicao] = useTransition();
  const formulario = useRef<HTMLFormElement>(null);
  const campoDaBusca = useRef<HTMLInputElement>(null);
  const caixaSemLembretes = useRef<HTMLInputElement>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(temporizador.current), []);

  // A URL também muda por fora (o menu "Pacientes" abre a lista sem filtro); quem está digitando não perde o texto.
  useEffect(() => {
    const campo = campoDaBusca.current;
    if (campo && document.activeElement !== campo) campo.value = busca;
    if (caixaSemLembretes.current) caixaSemLembretes.current.checked = soSemLembretes;
  }, [busca, soSemLembretes]);

  function navegar(): void {
    clearTimeout(temporizador.current);
    if (!formulario.current) return;
    const dados = new FormData(formulario.current);
    const texto = String(dados.get("busca") ?? "").trim();
    const consulta = new URLSearchParams();
    if (texto) consulta.set("busca", texto);
    if (dados.get("semLembretes") === "1") consulta.set("semLembretes", "1");
    const parametros = consulta.toString();
    const url = parametros ? `/admin/pacientes?${parametros}` : "/admin/pacientes";
    iniciarTransicao(() => router.replace(url, { scroll: false }));
  }

  function aoEnviar(evento: SubmitEvent<HTMLFormElement>): void {
    evento.preventDefault();
    navegar();
  }

  function aoDigitar(): void {
    clearTimeout(temporizador.current);
    temporizador.current = setTimeout(navegar, ESPERA_DA_DIGITACAO_MS);
  }

  return (
    <form ref={formulario} method="get" action="/admin/pacientes" onSubmit={aoEnviar} className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="busca" className="font-bold">
          Procurar pelo nome
        </label>
        <input
          ref={campoDaBusca}
          id="busca"
          name="busca"
          defaultValue={busca}
          onChange={aoDigitar}
          className={`${CLASSES_CAMPO} min-h-11 py-1 text-sm`}
        />
      </div>
      <label className="flex min-h-11 items-center gap-2 font-bold">
        <input
          ref={caixaSemLembretes}
          type="checkbox"
          name="semLembretes"
          value="1"
          defaultChecked={soSemLembretes}
          onChange={navegar}
          className="size-6"
        />
        Só quem não ativou os lembretes
      </label>
      <p aria-live="polite" className="min-h-6 w-full text-texto-suave">
        {procurando ? "Procurando…" : ""}
      </p>
    </form>
  );
}
