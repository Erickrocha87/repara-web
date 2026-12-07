"use client";

import { Icon } from "@/ui/Icon";
import { ErrorState } from "@/ui/States";

/** Route Handler that clears the session cookie and goes to `/entrar?expirou=1`. */
export const ROTA_SESSAO_EXPIRADA = "/sessao/expirada";

/**
 * Error state of the queue (spec AC-16). `mensagem` is app-owned pt-BR text chosen
 * on the server from the typed failure; it never carries server text. "Tentar
 * novamente" reloads, so the server asks the backend again.
 *
 * `reentrar` is for a backend `naoAutenticado`: the cookie still opens locally but
 * the backend refused it, so retrying would loop forever. The only way out is to end
 * the session, which a Server Component cannot do (it cannot write cookies), so the
 * link goes to a Route Handler that does. It is a plain `<a>`, never `next/link`:
 * a prefetch would log the user out without a click.
 */
export function ErroDaFila({ mensagem, reentrar = false }: { mensagem: string; reentrar?: boolean }) {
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
        <p className="text-[17px] font-bold text-erro">Não foi possível carregar as demandas.</p>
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
  return (
    <ErrorState
      title="Não foi possível carregar as demandas."
      description={mensagem}
      onRetry={() => window.location.reload()}
    />
  );
}
