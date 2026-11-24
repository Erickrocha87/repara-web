import "server-only";

import { after } from "next/server";

import type { TokenSessao } from "@/server/painel/dominio";
import type { Painel } from "@/server/painel/portas";

/**
 * Revokes a backend session without ever blocking the caller (spec AC-9, AC-20):
 * an error result, an exception or a slow backend never stops sign-in or sign-out.
 * The first attempt waits at most 5 s. With `novaTentativa` and a failure, ONE more
 * attempt is scheduled with `after()` (it runs once the response is sent, with the
 * same 5 s limit, and is not retried again). The backend treats an already revoked
 * session as success (the adapter maps its 401), so a retry after a slow first
 * attempt is harmless. The token is held only in these closures and never logged.
 */

export const ESPERA_MAXIMA_REVOGACAO_MS = 5_000;

async function tentarEncerrar(painel: Painel, token: TokenSessao): Promise<boolean> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  try {
    const resultado = await Promise.race([
      painel.autenticacao.encerrar(token),
      new Promise<"tempo">((resolve) => {
        temporizador = setTimeout(() => resolve("tempo"), ESPERA_MAXIMA_REVOGACAO_MS);
      }),
    ]);
    return resultado !== "tempo" && resultado.ok;
  } catch {
    // By design: revocation is best effort and the caller proceeds.
    return false;
  } finally {
    if (temporizador !== undefined) clearTimeout(temporizador);
  }
}

export async function revogarSemBloquear(
  painel: Painel,
  token: TokenSessao,
  opcoes: { novaTentativa: boolean } = { novaTentativa: false },
): Promise<void> {
  if (await tentarEncerrar(painel, token)) return;
  if (!opcoes.novaTentativa) return;
  try {
    after(async () => {
      await tentarEncerrar(painel, token);
    });
  } catch {
    // `after` outside a request scope throws: there is nothing more to do, and sign-out must not fail.
  }
}
