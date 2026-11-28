import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BotaoLink } from "@/components/Botao";
import { CascaPublica } from "@/components/CascaPublica";
import { BotaoLigar } from "@/components/ContatosDaClinica";
import { getOtpPhoneCookie, ROTA_ENTRAR_PACIENTE } from "@/features/auth/http";
import { formatPhoneDisplay } from "@/lib/telefone";
import { FormularioCodigo } from "./FormularioCodigo";

export const metadata: Metadata = { title: "Digite o código" };

/** Aparece para qualquer número digitado: a tela nunca revela se um celular é de paciente. */
export default async function PaginaCodigo() {
  const telefone = await getOtpPhoneCookie();
  if (!telefone) redirect(ROTA_ENTRAR_PACIENTE);

  return (
    <CascaPublica>
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold">Digite o código</h1>
        <p className="text-lg">Digite o código que a clínica passou para este número:</p>
        <p className="text-2xl font-bold">{formatPhoneDisplay(telefone)}</p>
      </div>

      <FormularioCodigo />

      <BotaoLink href="/entrar" variante="secundario">
        Trocar o número
      </BotaoLink>

      <div className="flex flex-col gap-3">
        <p className="text-lg">Não tem o código ou ele venceu? Ligue para a clínica e peça um novo código.</p>
        <BotaoLigar variante="secundario" />
      </div>
    </CascaPublica>
  );
}
