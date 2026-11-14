import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

export type VarianteBotao = "primario" | "secundario" | "perigo";

// min-h-14 = 3,5rem: 70px com a letra base de 20px, acima do mínimo de 56px do RNF02.
const BASE =
  "inline-flex min-h-14 w-full items-center justify-center rounded-xl border-2 px-5 py-3 text-center text-lg font-bold no-underline disabled:cursor-not-allowed disabled:opacity-70";

const VARIANTES: Record<VarianteBotao, string> = {
  primario: "border-primaria-forte bg-primaria text-white hover:bg-primaria-forte",
  secundario: "border-primaria-forte bg-superficie text-primaria-forte hover:bg-primaria-clara",
  perigo: "border-perigo bg-superficie text-perigo hover:bg-perigo-claro",
};

export function classesBotao(variante: VarianteBotao = "primario", extra = ""): string {
  return `${BASE} ${VARIANTES[variante]} ${extra}`.trim();
}

const BASE_PEQUENO =
  "inline-flex min-h-11 items-center justify-center rounded-lg border-2 px-3 py-1 text-center text-sm font-bold no-underline disabled:cursor-not-allowed disabled:opacity-70";

/** Botão menor, só para as telas densas da equipe (o paciente sempre usa o botão grande). */
export function classesBotaoPequeno(variante: VarianteBotao = "secundario", extra = ""): string {
  return `${BASE_PEQUENO} ${VARIANTES[variante]} ${extra}`.trim();
}

type BotaoProps =ComponentProps<"button"> & { variante?: VarianteBotao };

export function Botao({ variante = "primario", className, type = "submit", ...resto }: BotaoProps) {
  return <button type={type} className={classesBotao(variante, className)} {...resto} />;
}

type BotaoLinkProps = { href: string; variante?: VarianteBotao; children: ReactNode; className?: string };

/** Link interno com aparência de botão. Para `tel:` e `https://wa.me`, use <a> com classesBotao. */
export function BotaoLink({ href, variante = "primario", children, className }: BotaoLinkProps) {
  return (
    <Link href={href} className={classesBotao(variante, className)}>
      {children}
    </Link>
  );
}
