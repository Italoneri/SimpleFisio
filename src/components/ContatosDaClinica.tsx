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

/** "Falar no WhatsApp": abre a conversa com o número oficial e uma mensagem inicial já escrita. */
export async function BotaoWhatsapp() {
  const clinica = await obterClinica();
  const texto = encodeURIComponent(clinica.whatsappGreeting);

  return (
    <a
      href={`https://wa.me/${semMais(clinica.officialWhatsapp)}?text=${texto}`}
      className={classesBotao("secundario")}
      rel="noopener noreferrer"
    >
      Falar no WhatsApp
    </a>
  );
}
