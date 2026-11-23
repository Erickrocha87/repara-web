import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import "./globals.css";

// Figtree is a variable font: one file covers the 400 to 800 weights of the design.
const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Painel do gestor | Repara",
  description: "Painel de trabalho para servidores da prefeitura.",
  robots: { index: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${figtree.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
