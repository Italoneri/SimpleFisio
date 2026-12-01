import { err, ok, type Result } from "@/lib/result";

export const LIMITE_DO_LINK_DO_MAPA = 500;

const HOSTS_DO_LINK_CURTO = new Set(["maps.app.goo.gl"]);
const HOSTS_DO_MAPS = new Set(["maps.google.com", "maps.google.com.br"]);
const HOSTS_DO_GOOGLE = new Set(["google.com", "www.google.com", "google.com.br", "www.google.com.br"]);

/** O link vai para a tela do paciente: só Google Maps, em https, para um link estranho não virar golpe. */
function ehLinkDoGoogleMaps(url: URL): boolean {
  if (url.protocol !== "https:") return false;
  if (HOSTS_DO_LINK_CURTO.has(url.hostname) || HOSTS_DO_MAPS.has(url.hostname)) return true;
  return HOSTS_DO_GOOGLE.has(url.hostname) && url.pathname.startsWith("/maps");
}

/** Campo vazio tira o botão "Ver no Maps" do Início. */
export function lerLinkDoMapa(digitado: string): Result<string | null, "invalido"> {
  const link = digitado.trim();
  if (link === "") return ok(null);
  if (link.length > LIMITE_DO_LINK_DO_MAPA || !URL.canParse(link)) return err("invalido");
  return ehLinkDoGoogleMaps(new URL(link)) ? ok(link) : err("invalido");
}
