import { NextResponse, type NextRequest } from "next/server";

const UM_ANO_EM_SEGUNDOS = 31_536_000;

function montarCsp(nonce: string, emDesenvolvimento: boolean): string {
  const diretivas = [
    "default-src 'self'",
    // 'unsafe-eval' e o websocket só existem em desenvolvimento (recarga automática do Next).
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${emDesenvolvimento ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src 'self'${emDesenvolvimento ? " ws: wss:" : ""}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (!emDesenvolvimento) diretivas.push("upgrade-insecure-requests");
  return diretivas.join("; ");
}

/** Cabeçalhos de segurança em todas as páginas (RNF01). A autorização NÃO é feita aqui. */
export function proxy(request: NextRequest): NextResponse {
  const emDesenvolvimento = process.env.NODE_ENV === "development";
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = montarCsp(nonce, emDesenvolvimento);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  response.headers.set("X-Content-Type-Options", "nosniff");
  // "same-origin" e não "no-referrer": outros sites continuam sem saber de onde a pessoa veio, mas
  // com "no-referrer" o navegador manda `Origin: null` no envio comum de formulário (antes de o
  // JavaScript carregar) e o Next recusa a Server Action.
  response.headers.set("Referrer-Policy", "same-origin");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  // Páginas com dados de paciente não devem ficar guardadas em cache de navegador ou de rede.
  response.headers.set("Cache-Control", "no-store");
  if (!emDesenvolvimento) {
    response.headers.set("Strict-Transport-Security", `max-age=${UM_ANO_EM_SEGUNDOS}; includeSubDomains`);
  }
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|icons|sw.js|manifest.webmanifest).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
