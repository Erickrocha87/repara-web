import "server-only";

import {
  papelPermitidoNoPainel,
  type SessaoGestor,
} from "@/server/painel/dominio";
import type { Painel } from "@/server/painel/portas";

import { segundosAteExpirar } from "./cookie";
import { revogarSemBloquear } from "./revogar";
import { abrir, selar, SessaoGrandeDemaisError } from "./selo";

/**
 * Turns a session returned by the backend into the sealed cookie value (spec
 * AC-18, AC-19). Shared by the demo sign-in (Server Action) and the Google
 * callback (Route Handler); the caller writes the cookie, so each can use its
 * own response.
 *
 * - A role outside the panel's (`USUARIO`) never gets a cookie and its backend
 *   session is revoked at once.
 * - A session already expired, with an invalid expiry or too big for a cookie also
 *   gets no cookie, and the backend session is revoked: nothing is left behind.
 * - A new sign-in replaces the cookie (no session fixation) and the previous
 *   backend session is revoked before the value is returned.
 * - `Max-Age` never outlives the backend session (`accessTokenExpiraEm`).
 */

export type SessaoPreparada =
  | { ok: true; valor: string; maxAge: number }
  | { ok: false; causa: "naoAutorizado" | "indisponivel" };

export async function prepararSessao(entrada: {
  painel: Painel;
  segredo: Uint8Array;
  sessao: SessaoGestor;
  /** Value of the current session cookie, if the browser sent one. */
  cookieAtual: string | undefined;
}): Promise<SessaoPreparada> {
  const { painel, segredo, sessao } = entrada;

  if (!papelPermitidoNoPainel(sessao.gestor.papel)) {
    await revogarSemBloquear(painel, sessao.token);
    return { ok: false, causa: "naoAutorizado" };
  }

  const maxAge = segundosAteExpirar(sessao.expiraEm, new Date());
  let valor: string | undefined;
  if (maxAge !== undefined) {
    try {
      valor = selar(
        {
          token: sessao.token,
          expiraEmSeg: Math.floor(Date.parse(sessao.expiraEm) / 1000),
          gestor: { nome: sessao.gestor.nome, papel: sessao.gestor.papel },
        },
        segredo,
      );
    } catch (causa) {
      if (!(causa instanceof SessaoGrandeDemaisError)) throw causa;
    }
  }
  if (maxAge === undefined || valor === undefined) {
    await revogarSemBloquear(painel, sessao.token);
    return { ok: false, causa: "indisponivel" };
  }

  const anterior = abrir(entrada.cookieAtual, segredo);
  if (anterior.ok) await revogarSemBloquear(painel, anterior.conteudo.token);

  return { ok: true, valor, maxAge };
}
