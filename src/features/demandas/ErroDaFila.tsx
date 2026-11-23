"use client";

import { ErrorState } from "@/ui/States";

/**
 * Error state of the queue (spec AC-16). `mensagem` is app-owned pt-BR text chosen
 * on the server from the typed failure; it never carries server text. "Tentar
 * novamente" reloads, so the server asks the backend again.
 */
export function ErroDaFila({ mensagem }: { mensagem: string }) {
  return (
    <ErrorState
      title="Não foi possível carregar as demandas."
      description={mensagem}
      onRetry={() => window.location.reload()}
    />
  );
}
