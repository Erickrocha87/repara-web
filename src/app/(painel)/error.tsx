"use client";

import { AreaDeErro, CartaoDeErro, LinkParaAFila } from "@/features/shell/TelaDeErro";
import { Button } from "@/ui/Button";

/**
 * Boundary for unexpected render errors (AC-28). It never shows the error: in
 * production RSC masks it, and server text must not reach the screen. Session and
 * permission failures do not come here (`sessaoOuTela` renders their screens).
 * Inside the panel, menu beside it.
 */
export default function ErroDoPainel({ retry }: { retry: () => void }) {
  return (
    <AreaDeErro>
      <CartaoDeErro
        tom="erro"
        icone="alert"
        titulo="Algo deu errado nesta página"
        texto="Nada do que você salvou se perdeu. Tente de novo; se continuar, avise o suporte técnico da prefeitura."
        acoes={
          <>
            <Button variant="primary" size="lg" onClick={retry}>
              Tentar de novo
            </Button>
            <LinkParaAFila texto="Ir para a fila" discreto />
          </>
        }
      />
    </AreaDeErro>
  );
}
