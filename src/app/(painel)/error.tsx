"use client";

import { ErrorState } from "@/ui/States";

/**
 * Boundary for unexpected render errors (AC-28). It never shows the error: in
 * production RSC masks it, and server text must not reach the screen. Session and
 * permission failures do not come here (`sessaoOuTela` renders their screens).
 */
export default function ErroDoPainel({ retry }: { retry: () => void }) {
  return (
    <main className="p-8">
      <ErrorState
        title="Algo deu errado."
        description="Não foi possível exibir esta página. Tente novamente."
        onRetry={retry}
      />
    </main>
  );
}
