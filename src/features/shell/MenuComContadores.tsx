import { unstable_rethrow } from "next/navigation";

import type { Resultado } from "@/server/api/falhas";
import type { Contadores } from "@/server/painel/dominio";
import type { PainelRepositorio } from "@/server/painel/portas";

import { MenuAtualizado } from "./MenuAtualizado";

async function lerContadores(
  repositorio: PainelRepositorio,
): Promise<Resultado<Contadores> | undefined> {
  try {
    return await repositorio.contadores();
  } catch (erro) {
    // Framework control flow (redirect, notFound, request-time bailouts) must pass through.
    unstable_rethrow(erro);
    // Any other throw (adapter bug, network layer): no counters, and nothing is shown or logged.
    return undefined;
  }
}

/**
 * Server Component: loads the counters (request-time data, so the caller mounts it
 * behind Suspense) and hands only the numbers to the client menu. A failed call
 * (`ok: false`) or a throw shows the menu without counters; it never blocks the
 * panel nor shows server text. The repository stays on the server: it is not passed
 * to a Client Component.
 *
 * Freshness: the counters are read here when the layout renders (full page load or
 * refresh). The layout is not re-rendered on client navigations, so `MenuAtualizado`
 * reads them again on each navigation and when the tab becomes visible again
 * (docs/RELATORIO_DECISOES.md, decision 11, revised 2026-12-07).
 */
export async function MenuComContadores({
  repositorio,
  administrador = false,
}: {
  repositorio: PainelRepositorio;
  administrador?: boolean;
}) {
  const resultado = await lerContadores(repositorio);
  return (
    <MenuAtualizado
      contadores={resultado?.ok ? resultado.valor : undefined}
      administrador={administrador}
    />
  );
}
