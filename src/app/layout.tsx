import type { Metadata } from "next";
import { Figtree, Roboto } from "next/font/google";
import { Notificacoes } from "@/ui/Notificacoes";

import "./globals.css";

// Figtree is a variable font: one file covers the 400 to 800 weights of the design.
const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
});

// Roboto 500 only for the "Continuar com o Google" button (Google's brand guideline for its button).
const roboto = Roboto({
  variable: "--font-roboto",
  subsets: ["latin"],
  weight: "500",
  preload: false,
});

export const metadata: Metadata = {
  title: "Painel do gestor | Repara",
  description: "Painel de trabalho para servidores da prefeitura.",
  robots: { index: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${figtree.variable} ${roboto.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Notificacoes />
        {children}
      </body>
    </html>
  );
}
