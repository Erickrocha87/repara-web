import type { Metadata } from "next";

import { CartaoDeErro, LinkParaAFila, PaginaDeErro } from "@/features/shell/TelaDeErro";

export const metadata: Metadata = {
  title: "Página não encontrada · Repara",
  robots: { index: false, follow: false },
};

/**
 * Any unknown address (instead of Next's default black page, in English). Outside the panel:
 * it also shows without a session (the link to the queue sends that person to the sign-in).
 */
export default function PaginaNaoEncontrada() {
  return (
    <PaginaDeErro>
      <CartaoDeErro
        tom="neutro"
        icone="pin"
        titulo="Página não encontrada"
        texto="O endereço pode ter mudado ou estar incompleto. Volte para a fila e siga de lá."
        acoes={<LinkParaAFila />}
      />
    </PaginaDeErro>
  );
}
