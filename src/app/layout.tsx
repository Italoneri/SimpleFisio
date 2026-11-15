import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { RegistrarServiceWorker } from "@/components/RegistrarServiceWorker";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Clínica de Fisioterapia", template: "%s · Clínica de Fisioterapia" },
  description: "Suas consultas de fisioterapia na clínica-escola.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0a5c4a",
  width: "device-width",
  initialScale: 1,
};

// Aplica o tamanho de letra escolhido antes de a página aparecer, para o texto não "pular".
const APLICAR_LETRA = `try{var l=localStorage.getItem("sf-letra");if(l==="grande"||l==="maior")document.documentElement.dataset.letra=l}catch(e){}`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: APLICAR_LETRA }} />
      </head>
      <body className="flex min-h-dvh flex-col antialiased">
        {children}
        <RegistrarServiceWorker />
      </body>
    </html>
  );
}
