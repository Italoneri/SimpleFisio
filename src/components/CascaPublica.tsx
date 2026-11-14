import type { ReactNode } from "react";
import { obterClinica } from "@/features/configuracoes/clinica";
import { AumentarLetra } from "./AumentarLetra";
import { AvisoSeguranca } from "./AvisoSeguranca";

/** Moldura das telas do paciente antes de entrar: nome da clínica, letra maior e aviso contra golpes. */
export async function CascaPublica({ children }: { children: ReactNode }) {
  const clinica = await obterClinica();

  return (
    <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-lg font-bold text-primaria-forte">{clinica.clinicName}</p>
        <AumentarLetra />
      </header>
      <main className="flex flex-1 flex-col gap-6">{children}</main>
      <footer>
        <AvisoSeguranca />
      </footer>
    </div>
  );
}
