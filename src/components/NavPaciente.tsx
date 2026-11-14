"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// No máximo 4 itens, grandes e sempre com texto (RNF02). Não acrescente um quinto.
const ITENS = [
  { href: "/inicio", rotulo: "Início" },
  { href: "/consultas", rotulo: "Minhas consultas" },
  { href: "/historico", rotulo: "Histórico" },
  { href: "/falar", rotulo: "Falar com a clínica" },
] as const;

// 2.8rem = 56px com a letra base: o mínimo de toque do RNF02, sem o menu tomar a tela do cartão da consulta.
const BASE =
  "flex min-h-[2.8rem] items-center justify-center rounded-xl border-2 px-2 py-1 text-center text-base font-bold leading-tight no-underline";
const ATUAL = "border-primaria-forte bg-primaria text-white";
const OUTRO = "border-primaria-forte bg-superficie text-primaria-forte";

export function NavPaciente() {
  const caminho = usePathname();

  return (
    <nav
      aria-label="Menu principal"
      className="sticky bottom-0 border-t-2 border-borda bg-fundo px-4 py-2"
    >
      <ul className="mx-auto grid w-full max-w-xl grid-cols-2 gap-2">
        {ITENS.map((item) => {
          const atual = caminho === item.href || caminho.startsWith(`${item.href}/`);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={atual ? "page" : undefined}
                className={`${BASE} ${atual ? ATUAL : OUTRO}`}
              >
                {item.rotulo}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
