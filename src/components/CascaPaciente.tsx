import type { ReactNode } from "react";
import { obterClinica } from "@/features/configuracoes/clinica";
import { AumentarLetra } from "./AumentarLetra";
import { AvisoSeguranca } from "./AvisoSeguranca";
import { NavPaciente } from "./NavPaciente";

/**
 * Moldura das telas do paciente depois de entrar: nome da clínica, botão de letra maior,
 * aviso contra golpes e a navegação fixa de quatro itens.
 */
export async function CascaPaciente({ children }: { children: ReactNode }) {
  const clinica = await obterClinica();

  return (
    <>
      <div className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-4 px-4 py-4">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-base font-bold text-primaria-forte">{clinica.clinicName}</p>
          <AumentarLetra />
        </header>
        <main className="flex flex-1 flex-col gap-4">{children}</main>
        <AvisoSeguranca />
      </div>
      <NavPaciente />
    </>
  );
}
