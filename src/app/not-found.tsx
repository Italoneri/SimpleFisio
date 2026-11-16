import type { Metadata } from "next";
import { BotaoLink } from "@/components/Botao";

export const metadata: Metadata = { title: "Página não encontrada" };

export default function PaginaNaoEncontrada() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-5">
      <h1 className="text-3xl font-bold">Página não encontrada</h1>
      <p className="text-lg">Este endereço não existe ou mudou de lugar. Nada de errado aconteceu com a sua conta.</p>
      <BotaoLink href="/">Voltar para o início</BotaoLink>
    </main>
  );
}
