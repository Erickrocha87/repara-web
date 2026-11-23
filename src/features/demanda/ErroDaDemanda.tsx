"use client";

import { ROTA_SESSAO_EXPIRADA } from "@/features/demandas/ErroDaFila";
import { ErrorState } from "@/ui/States";

/**
 * Error state of the demanda detail (spec AC-28). `titulo` and `mensagem` are app-owned
 * pt-BR text chosen on the server from a typed failure; never server text. Same rule as
 * `ErroDaFila` for a backend 401 (`reentrar`): the only way out is the Route Handler
 * that ends the session, reached by a plain `<a>` (never `next/link`: a prefetch would
 * log the user out).
 */
export function ErroDaDemanda({
  titulo,
  mensagem,
  reentrar = false,
}: {
  titulo: string;
  mensagem: string;
  reentrar?: boolean;
}) {
  if (reentrar) {
    return (
      <div
        role="alert"
        className="flex flex-col items-center gap-2 rounded-14 border border-line-2 bg-white px-6 py-10 text-center"
      >
        <p className="text-[16px] font-bold text-warn">{titulo}</p>
        <p className="text-[14.5px] text-ink-2">{mensagem}</p>
        <a href={ROTA_SESSAO_EXPIRADA} className="mt-2 text-[14.5px] font-bold text-brand underline">
          Entrar novamente
        </a>
      </div>
    );
  }
  return <ErrorState title={titulo} description={mensagem} onRetry={() => window.location.reload()} />;
}
