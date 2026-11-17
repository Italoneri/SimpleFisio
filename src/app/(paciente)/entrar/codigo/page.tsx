import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BotaoLink } from "@/components/Botao";
import { CascaPublica } from "@/components/CascaPublica";
import { getOtpPhoneCookie, ROTA_ENTRAR_PACIENTE } from "@/features/auth/http";
import { formatPhoneDisplay } from "@/lib/telefone";
import { FormularioCodigo } from "./FormularioCodigo";

export const metadata: Metadata = { title: "Digite o código" };

export default async function PaginaCodigo() {
  const telefone = await getOtpPhoneCookie();
  if (!telefone) redirect(ROTA_ENTRAR_PACIENTE);

  return (
    <CascaPublica>
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold">Digite o código</h1>
        <p className="text-lg">
          Se este número estiver cadastrado, o código chega em instantes por mensagem (SMS):
        </p>
        <p className="text-2xl font-bold">{formatPhoneDisplay(telefone)}</p>
        <p className="text-lg">Se a clínica passou um código para você, digite esse código.</p>
      </div>

      <FormularioCodigo />

      <BotaoLink href="/entrar" variante="secundario">
        Trocar o número
      </BotaoLink>
    </CascaPublica>
  );
}
