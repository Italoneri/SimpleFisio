import { cache } from "react";
import { db } from "@/lib/db";
import type { ClinicSettings } from "@/generated/prisma/client";

/** Configurações da clínica. Criadas pelo seed e editadas pelo admin em /admin/configuracoes. */
export const obterClinica = cache(async (): Promise<ClinicSettings> => {
  const clinica = await db.clinicSettings.findUnique({ where: { id: "clinica" } });
  if (!clinica) {
    throw new Error("Configurações da clínica não encontradas. Rode `pnpm db:seed`.");
  }
  return clinica;
});
