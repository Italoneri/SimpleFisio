import { obterClinica } from "@/features/configuracoes/clinica";
import { classesBotao, type VarianteBotao } from "./Botao";

const semMais = (telefone: string): string => telefone.replace("+", "");

/** "Ligar para a clínica": abre o discador com o número oficial configurado pelo admin. */
export async function BotaoLigar({ variante = "primario" }: { variante?: VarianteBotao }) {
  const clinica = await obterClinica();

  return (
    <a href={`tel:${clinica.officialPhone}`} className={classesBotao(variante)}>
      Ligar para a clínica
    </a>
  );
}

/**
 * "Falar no WhatsApp": abre a conversa com o número oficial e uma mensagem inicial já escrita.
 * O WhatsApp é opcional: sem número configurado, o botão não aparece.
 */
export async function BotaoWhatsapp() {
  const clinica = await obterClinica();
  if (!clinica.officialWhatsapp) return null;
  const mensagem = clinica.whatsappGreeting ? `?text=${encodeURIComponent(clinica.whatsappGreeting)}` : "";

  return (
    <a
      href={`https://wa.me/${semMais(clinica.officialWhatsapp)}${mensagem}`}
      className={classesBotao("secundario")}
      rel="noopener noreferrer"
    >
      Falar no WhatsApp
    </a>
  );
}
