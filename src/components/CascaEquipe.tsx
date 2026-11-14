import Link from "next/link";
import type { ReactNode } from "react";
import { sair } from "@/features/auth/actions";
import { classesBotaoPequeno } from "./Botao";

type Item = { href: string; rotulo: string };

const MENU: Record<"ADMIN" | "PROFISSIONAL", Item[]> = {
  ADMIN: [
    { href: "/admin/agenda", rotulo: "Agenda" },
    { href: "/admin/pacientes", rotulo: "Pacientes" },
    { href: "/admin/profissionais", rotulo: "Profissionais" },
    { href: "/admin/salas", rotulo: "Salas" },
    { href: "/admin/lembretes", rotulo: "Lembretes" },
    { href: "/admin/auditoria", rotulo: "Auditoria" },
    { href: "/admin/configuracoes", rotulo: "Configurações" },
  ],
  PROFISSIONAL: [{ href: "/profissional/agenda", rotulo: "Minha agenda" }],
};

type CascaEquipeProps = { perfil: "ADMIN" | "PROFISSIONAL"; nome: string; children: ReactNode };

/** Moldura do painel da equipe: mais densa que a do paciente, mas ainda com texto e alvos grandes. */
export function CascaEquipe({ perfil, nome, children }: CascaEquipeProps) {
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
        <nav aria-label="Menu da equipe">
          <ul className="flex flex-wrap gap-2">
            {MENU[perfil].map((item) => (
              <li key={item.href}>
                <Link href={item.href} className={classesBotaoPequeno("secundario")}>
                  {item.rotulo}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main className="flex flex-1 flex-col gap-6">{children}</main>
    </div>
  );
}
