import type { Metadata } from "next";
import { BotaoLink } from "@/components/Botao";
import { CascaPublica } from "@/components/CascaPublica";
import { obterClinica } from "@/features/configuracoes/clinica";
import { formatPhoneDisplay } from "@/lib/telefone";

export const metadata: Metadata = { title: "Como saber se é mesmo a clínica?" };

const A_CLINICA_NUNCA = [
  "Pede dinheiro, Pix, depósito ou dados do seu banco.",
  "Pede senha ou o código de 6 números que a recepção entrega a você.",
  "Manda mensagem com link para você tocar.",
  "Pede para você instalar outro aplicativo.",
];

/** Tela pública de confiança: os idosos atendidos têm medo de golpes, e muitos já foram vítimas. */
export default async function PaginaEAClinica() {
  const clinica = await obterClinica();

  return (
    <CascaPublica>
      <h1 className="text-3xl font-bold">Como saber se é mesmo a clínica?</h1>

      <section aria-labelledby="numeros" className="rounded-2xl border-4 border-primaria-forte bg-superficie p-5">
        <h2 id="numeros" className="text-xl font-bold text-primaria-forte">
          Os números oficiais da {clinica.clinicName}
        </h2>
        <p className="mt-3 text-lg">Telefone</p>
        <p className="text-3xl font-bold">{formatPhoneDisplay(clinica.officialPhone)}</p>
        {clinica.officialWhatsapp ? (
          <>
            <p className="mt-3 text-lg">WhatsApp</p>
            <p className="text-3xl font-bold">{formatPhoneDisplay(clinica.officialWhatsapp)}</p>
          </>
        ) : null}
        <p className="mt-3 text-lg">
          {clinica.officialWhatsapp
            ? "Se a ligação ou a mensagem vier de outro número, desconfie."
            : "Se a ligação vier de outro número, desconfie."}
        </p>
      </section>

      <section aria-labelledby="nunca" className="flex flex-col gap-3">
        <h2 id="nunca" className="text-2xl font-bold">
          A clínica nunca:
        </h2>
        <ul className="flex list-disc flex-col gap-2 pl-6 text-lg">
          {A_CLINICA_NUNCA.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="duvida" className="flex flex-col gap-3">
        <h2 id="duvida" className="text-2xl font-bold">
          Ficou em dúvida?
        </h2>
        <p className="text-lg">
          Desligue ou não responda. Depois, ligue você mesmo para o telefone oficial acima e pergunte.
          Os lembretes de consulta chegam sem link: para ver os detalhes, abra o aplicativo pelo ícone
          na tela do seu celular.
        </p>
      </section>

      <BotaoLink href="/" variante="secundario">
        Voltar
      </BotaoLink>
    </CascaPublica>
  );
}
