"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { classesBotaoPequeno } from "./Botao";

type Perfil = "ADMIN" | "PROFISSIONAL";
type Item = { href: string; rotulo: string };

const MENU: Record<Perfil, Item[]> = {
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

/**
 * Menu da equipe. No celular fica em uma linha só, que rola de lado: com os sete itens quebrando
 * em quatro linhas, o conteúdo da página só começava depois de meia tela.
 */
export function NavEquipe({ perfil }: { perfil: Perfil }) {
  const caminho = usePathname();
  const itemAtual = useRef<HTMLAnchorElement>(null);

  // O item da página aberta pode estar fora da parte visível da linha.
  useEffect(() => {
    itemAtual.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [caminho]);

  return (
    <nav aria-label="Menu da equipe">
      {/* A folga (p-1) deixa o contorno de foco aparecer inteiro dentro da área que rola. */}
      <ul className="-m-1 flex gap-2 overflow-x-auto p-1 sm:flex-wrap">
        {MENU[perfil].map((item) => {
          const atual = caminho === item.href || caminho.startsWith(`${item.href}/`);
          return (
            <li key={item.href} className="shrink-0">
              <Link
                ref={atual ? itemAtual : undefined}
                href={item.href}
                aria-current={atual ? "page" : undefined}
                className={classesBotaoPequeno(atual ? "primario" : "secundario", "whitespace-nowrap")}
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
