"use client";

import { Button } from "@/ui/Button";

/** "Tentar novamente": reloads the current page so the server checks the session again. */
export function RecarregarPagina() {
  return (
    <Button variant="secondary" onClick={() => window.location.reload()}>
      Tentar novamente
    </Button>
  );
}
