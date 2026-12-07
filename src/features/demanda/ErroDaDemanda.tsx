"use client";

import { ROTA_SESSAO_EXPIRADA } from "@/features/demandas/ErroDaFila";
import { Icon } from "@/ui/Icon";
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
        className="flex flex-col items-center gap-2 rounded-14 bg-white px-6 py-10 text-center shadow-[inset_0_0_0_1px_var(--color-line)]"
      >
        <span
          aria-hidden="true"
          className="mb-1 flex size-12 items-center justify-center rounded-full bg-erro-bg text-erro"
        >
          <Icon name="alert" size={24} />
        </span>
        <p className="text-[17px] font-bold text-erro">{titulo}</p>
        <p className="max-w-[44ch] text-[15px] text-ink-2">{mensagem}</p>
        <a
          href={ROTA_SESSAO_EXPIRADA}
          className="mt-2 inline-flex min-h-11 items-center justify-center rounded-10 bg-brand px-[18px] text-[15px] font-bold text-white hover:bg-brand-hover"
        >
          Entrar novamente
        </a>
      </div>
    );
  }
  return <ErrorState title={titulo} description={mensagem} onRetry={() => window.location.reload()} />;
}
