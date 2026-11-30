import type { ReactNode } from "react";
import { sair } from "@/features/auth/actions";
import { AtualizarSozinho } from "./AtualizarSozinho";
import { classesBotaoPequeno } from "./Botao";
import { NavEquipe } from "./NavEquipe";

type CascaEquipeProps = { nome: string; children: ReactNode };

/** Moldura do painel da equipe: mais densa que a do paciente, mas ainda com texto e alvos grandes. */
export function CascaEquipe({ nome, children }: CascaEquipeProps) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-4 text-sm">
      <header className="flex flex-col gap-3 border-b-2 border-borda pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-base font-bold text-primaria-forte">Clínica de Fisioterapia · painel da equipe</p>
          <form action={sair} className="flex items-center gap-3">
            <span>{nome}</span>
            <button type="submit" className={classesBotaoPequeno("secundario")}>
              Sair
            </button>
          </form>
        </div>
        <NavEquipe />
      </header>
      <main className="flex flex-1 flex-col gap-6">{children}</main>
      <AtualizarSozinho />
    </div>
  );
}
