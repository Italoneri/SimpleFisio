import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BotaoLink } from "@/components/Botao";
import { CascaPublica } from "@/components/CascaPublica";
import { getOtpPhoneCookie, ROTA_ENTRAR_PACIENTE } from "@/features/auth/http";
import { formatPhoneDisplay } from "@/lib/telefone";
import { FormularioCodigo, type OrigemDoCodigo } from "./FormularioCodigo";

export const metadata: Metadata = { title: "Digite o código" };

const EXPLICACAO: Record<OrigemDoCodigo, string> = {
  sms: "Se este número estiver cadastrado, o código chega em instantes por mensagem (SMS):",
  clinica: "Digite o código que a clínica passou para este número:",
};

export default async function PaginaCodigo({ searchParams }: PageProps<"/entrar/codigo">) {
  const telefone = await getOtpPhoneCookie();
  if (!telefone) redirect(ROTA_ENTRAR_PACIENTE);
  // Só muda os textos: a conferência do código é a mesma nos dois caminhos.
  const origem: OrigemDoCodigo = (await searchParams).origem === "clinica" ? "clinica" : "sms";

  return (
    <CascaPublica>
      <div className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold">Digite o código</h1>
        <p className="text-lg">{EXPLICACAO[origem]}</p>
        <p className="text-2xl font-bold">{formatPhoneDisplay(telefone)}</p>
        {origem === "sms" ? (
          <p className="text-lg">Se a clínica passou um código para você, pode digitar esse código aqui.</p>
        ) : null}
      </div>

      <FormularioCodigo origem={origem} />

      <BotaoLink href="/entrar" variante="secundario">
        Trocar o número
      </BotaoLink>
    </CascaPublica>
  );
}
