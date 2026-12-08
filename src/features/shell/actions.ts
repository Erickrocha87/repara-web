"use server";

import { unstable_rethrow } from "next/navigation";

import type { Contadores } from "@/server/painel/dominio";
import { executarComSessao } from "@/server/session/dal";

/**
 * Fresh menu counters (decision 11, revised by the owner on 2026-12-07): the layout reads them
 * only on a full render, so the menu asks again on each navigation and when the tab becomes
 * visible again (`MenuAtualizado`). Called only on those user actions, never on a timer: every
 * backend request renews the session's idle time (contract: "never poll, counters included").
 *
 * Plain numbers only. Any failure is `undefined`: the menu keeps the numbers it has, and a dead
 * session is handled by the next page render, not here.
 */
export async function lerContadoresDoMenu(): Promise<Contadores | undefined> {
  try {
    const resultado = await executarComSessao(({ repositorio }) => repositorio.contadores());
    return resultado.ok ? resultado.valor : undefined;
  } catch (erro) {
    // Framework control flow must pass through; anything else is "no fresh numbers".
    unstable_rethrow(erro);
    return undefined;
  }
}
