import type { Metadata } from "next";
import Link from "next/link";
import { CascaPaciente } from "@/components/CascaPaciente";
import { BotaoLigar, BotaoWhatsapp } from "@/components/ContatosDaClinica";
import { requirePatient } from "@/features/auth/http";
import { obterClinica } from "@/features/configuracoes/clinica";
import { formatPhoneDisplay } from "@/lib/telefone";

export const metadata: Metadata = { title: "Falar com a clínica" };

export default async function PaginaFalar() {
  await requirePatient();
  const clinica = await obterClinica();

  return (
    <CascaPaciente>
      <h1 className="text-3xl font-bold">Falar com a clínica</h1>
      <p className="text-lg">Para marcar, desmarcar ou tirar dúvidas, fale com a recepção.</p>

      <BotaoLigar />
      <p className="text-lg">
        Telefone da clínica: <strong>{formatPhoneDisplay(clinica.officialPhone)}</strong>
      </p>

      {clinica.officialWhatsapp ? (
        <>
          <BotaoWhatsapp />
          <p className="text-lg">
            WhatsApp da clínica: <strong>{formatPhoneDisplay(clinica.officialWhatsapp)}</strong>
          </p>
        </>
      ) : null}

      <Link href="/e-a-clinica" className="text-lg font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Como saber se é mesmo a clínica?
      </Link>
      <Link href="/privacidade" className="text-lg font-bold text-primaria-forte underline inline-flex min-h-11 items-center">
        Quais dados a clínica guarda?
      </Link>
    </CascaPaciente>
  );
}
