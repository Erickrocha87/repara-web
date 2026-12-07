"use client";

import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/ui/Button";

/** Seconds between automatic tries. */
export const SEGUNDOS_ENTRE_TENTATIVAS = 10;

/** "Tentar novamente": reloads the current page so the server checks the session again. */
export function RecarregarPagina() {
  return (
    <Button variant="secondary" onClick={() => window.location.reload()}>
      Tentar novamente
    </Button>
  );
}

/**
 * The retry of the "server unavailable" screen: a countdown that reloads the page on its own
 * (the server checks the session again), a "Tentar agora" button that does it at once, and an
 * extra action beside it. The ticking number is hidden from screen readers (a status read every
 * second would flood them); they get one fixed sentence instead.
 */
export function NovaTentativa({ acaoExtra }: { acaoExtra?: ReactNode }) {
  const [restam, setRestam] = useState(SEGUNDOS_ENTRE_TENTATIVAS);

  useEffect(() => {
    if (restam <= 0) {
      window.location.reload();
      return;
    }
    const id = window.setTimeout(() => setRestam((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [restam]);

  return (
    <>
      <div className="flex items-center gap-2.5 rounded-12 bg-canvas px-3.5 py-3 text-[14.5px] text-ink-2">
        <span
          aria-hidden="true"
          className="size-4 shrink-0 animate-spin rounded-full border-2 border-line-2 border-t-brand motion-reduce:animate-none"
        />
        <span aria-hidden="true">
          {restam > 0 ? (
            <>
              Tentando de novo em <strong className="text-ink tabular-nums">{restam} s</strong>…
            </>
          ) : (
            "Tentando de novo…"
          )}
        </span>
        <span className="sr-only">
          O painel tenta de novo sozinho a cada {SEGUNDOS_ENTRE_TENTATIVAS} segundos.
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" size="lg" onClick={() => window.location.reload()}>
          Tentar agora
        </Button>
        {acaoExtra}
      </div>
    </>
  );
}
