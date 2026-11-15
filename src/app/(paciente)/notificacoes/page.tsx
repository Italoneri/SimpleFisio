import type { Metadata } from "next";
import { BotaoLink } from "@/components/Botao";
import { CascaPaciente } from "@/components/CascaPaciente";
import { requirePatient } from "@/features/auth/http";
import { env } from "@/lib/env";
import { AtivarLembretes } from "./AtivarLembretes";

export const metadata: Metadata = { title: "Lembretes no celular" };

export default async function PaginaNotificacoes() {
  await requirePatient();
  const chavePublica = env.VAPID_PUBLIC_KEY;

  return (
    <CascaPaciente>
      <h1 className="text-2xl font-bold">Lembretes no celular</h1>
      <p className="text-lg">
        Ative para receber um aviso neste celular antes de cada consulta. O aviso chega sem link: para
        ver os detalhes, abra o aplicativo.
      </p>

      {chavePublica ? (
        <AtivarLembretes chavePublica={chavePublica} />
      ) : (
        <p role="status" className="rounded-lg border-2 border-aviso-texto bg-aviso px-4 py-3 text-lg text-aviso-texto">
          Os lembretes pelo aplicativo ainda não estão disponíveis. Para confirmar sua consulta, ligue
          para a clínica.
        </p>
      )}

      <BotaoLink href="/inicio" variante="secundario">
        Voltar
      </BotaoLink>
    </CascaPaciente>
  );
}
