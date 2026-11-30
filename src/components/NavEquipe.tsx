"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { classesBotaoPequeno } from "./Botao";

type Item = { href: string; rotulo: string };

const MENU: readonly Item[] = [
  { href: "/admin/agenda", rotulo: "Agenda" },
  { href: "/admin/agenda/suspensoes", rotulo: "Atendimento suspenso" },
  { href: "/admin/pacientes", rotulo: "Pacientes" },
  { href: "/admin/equipe", rotulo: "Equipe" },
  { href: "/admin/lembretes", rotulo: "Lembretes" },
  { href: "/admin/avaliacoes", rotulo: "Avaliações" },
  { href: "/admin/auditoria", rotulo: "Auditoria" },
  { href: "/admin/configuracoes", rotulo: "Configurações" },
];

const abre = (caminho: string, item: Item): boolean => caminho === item.href || caminho.startsWith(`${item.href}/`);

/** O item mais específico: "/admin/agenda/suspensoes/x" é "Atendimento suspenso", não "Agenda". */
function itemDaPagina(caminho: string): Item | undefined {
  return MENU.filter((item) => abre(caminho, item)).sort((a, b) => b.href.length - a.href.length)[0];
}

/**
 * Menu da equipe. No celular fica em uma linha só, que rola de lado: com todos os itens quebrando
 * em quatro linhas, o conteúdo da página só começava depois de meia tela.
 */
export function NavEquipe() {
  const caminho = usePathname();
  const itemAtual = useRef<HTMLAnchorElement>(null);
  const hrefAtual = itemDaPagina(caminho)?.href;

  // O item da página aberta pode estar fora da parte visível da linha.
  useEffect(() => {
    itemAtual.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [caminho]);

  return (
    <nav aria-label="Menu da equipe">
      {/* A folga (p-1) deixa o contorno de foco aparecer inteiro dentro da área que rola. */}
      <ul className="-m-1 flex gap-2 overflow-x-auto p-1 sm:flex-wrap">
        {MENU.map((item) => {
          const atual = item.href === hrefAtual;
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
