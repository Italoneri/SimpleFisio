// Service worker do SimpleFisio. Pequeno de propósito: mostra o lembrete que chega por push,
// abre o aplicativo ao tocar nele e mostra uma tela simples quando não há internet.
// Não guarda nenhuma página no aparelho: as telas têm dados de paciente e o celular pode ser de mais de uma pessoa.

const TITULO_PADRAO = "Clínica de Fisioterapia";
const TEXTO_PADRAO = "Você tem um aviso da clínica. Abra o aplicativo para ver.";
const INICIO = "/inicio";

// A tela vai inteira aqui dentro (sem arquivos de fora) porque, sem internet, nada mais carrega.
const TELA_SEM_INTERNET = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sem internet</title>
<style>
  html { font-size: 125%; }
  body { margin: 0; padding: 1.5rem 1rem; background: #fffdf8; color: #1a1a1a; line-height: 1.5;
    font-family: system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif; }
  main { max-width: 36rem; margin: 0 auto; }
  h1 { font-size: 1.875rem; margin: 0 0 1rem; }
  p { font-size: 1.125rem; margin: 0 0 1rem; }
  a { display: flex; align-items: center; justify-content: center; min-height: 3.5rem; margin: 1.5rem 0;
    padding: 0.75rem 1.25rem; border: 2px solid #06392e; border-radius: 0.75rem; background: #0a5c4a;
    color: #ffffff; font-size: 1.125rem; font-weight: 700; text-align: center; text-decoration: none; }
  a:focus-visible { outline: 4px solid #1d4ed8; outline-offset: 3px; }
  .aviso { padding: 0.75rem 1rem; border-radius: 0.5rem; background: #fff1c2; color: #3a2c00; font-weight: 600; }
</style>
</head>
<body>
<main>
  <h1>Sem internet</h1>
  <p>O aplicativo não conseguiu abrir porque o celular está sem internet.</p>
  <p>Confira se o Wi-Fi ou os dados móveis estão ligados e toque no botão abaixo.</p>
  <a href="">Tentar de novo</a>
  <p>Se precisar falar sobre a sua consulta, ligue para a clínica.</p>
  <p class="aviso">A clínica nunca pede dinheiro, Pix ou senhas.</p>
</main>
</body>
</html>`;

function lerLembrete(data) {
  if (!data) return {};
  try {
    return data.json() ?? {};
  } catch {
    // Push sem JSON válido: cai no aviso genérico, que manda a pessoa abrir o aplicativo.
    return {};
  }
}

async function abrirAplicativo() {
  const janelas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  if (janelas.length > 0) return janelas[0].focus();
  return self.clients.openWindow(INICIO);
}

function telaSemInternet() {
  return new Response(TELA_SEM_INTERNET, {
    status: 503,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  const lembrete = lerLembrete(event.data);
  event.waitUntil(
    self.registration.showNotification(lembrete.title || TITULO_PADRAO, {
      body: lembrete.body || TEXTO_PADRAO,
      icon: "/icons/icon-192.png",
      badge: "/icons/maskable-192.png",
      lang: "pt-BR",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(abrirAplicativo());
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(telaSemInternet));
});
