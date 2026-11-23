import type { PainelRepositorio } from "@/server/painel/portas";

import { MenuPrincipal } from "./MenuPrincipal";

/**
 * Server Component: loads the counters (request-time data, so the caller mounts it
 * behind Suspense) and hands only the numbers to the client menu. A failed call
 * shows the menu without counters; it never blocks the panel nor shows server text.
 * The repository stays on the server: it is not passed to a Client Component.
 */
export async function MenuComContadores({ repositorio }: { repositorio: PainelRepositorio }) {
  const resultado = await repositorio.contadores();
  return <MenuPrincipal contadores={resultado.ok ? resultado.valor : undefined} />;
}
