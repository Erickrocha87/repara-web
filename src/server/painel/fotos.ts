import "server-only";

import { falhou, type PainelFailure, type Resultado } from "@/server/api/falhas";
import { executarComSessaoSelada } from "@/server/session/dal";

import type { FotoBytes } from "./dominio";
import { bytesCombinamComTipo, MAX_BYTES_FOTO } from "./regras-foto";

export { MAX_BYTES_FOTO };

/**
 * Photo proxy of the panel (spec T9, AC-8, AC-18, "Fotos de cidadãos"). The browser
 * asks `/api/fotos/{id}` and gets the bytes through the Next server with the manager's
 * session; it never sees a backend URL, a token or a pre-signed link.
 *
 * Everything goes through the repository port (`sessao.repositorio.foto`), so this file
 * works the same for the demo and for the HTTP adapter (composed in `painel-http.ts`) and
 * never imports either.
 * The port receives only an id that passed `ID_FOTO`; building the backend path from it
 * is the adapter's job and it may only append it to its own fixed route.
 */

/**
 * Accepted image ids: 1 to 64 of letters, digits, `-` and `_`, starting alphanumeric.
 * No dot, slash, backslash, percent, colon or whitespace, so a forged id cannot be a path
 * (`..`, `%2e%2e`, `a/b`), another host or a query. This is the port's limit, wide enough
 * for the demo ids (`11-1`); the HTTP adapter accepts only the backend's numeric id.
 */
export const ID_FOTO = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

/**
 * Longest wait for the repository: a backstop above the HTTP adapter's own timeout
 * (`TIMEOUT_FOTO_MS`), which is the one that aborts the request.
 */
export const LIMITE_MS_FOTO = 40_000;

const CABECALHOS_BASE = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  // The answer depends on the session cookie; a shared cache must never reuse it for another caller.
  Vary: "Cookie",
  // Opened on its own, the answer can run nothing, and only this site may embed it.
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
} as const;

function vazia(status: number, extra: Record<string, string> = {}): Response {
  return new Response(null, { status, headers: { ...CABECALHOS_BASE, ...extra } });
}

class TempoEsgotado extends Error {}

function comLimite<T>(promessa: Promise<T>, ms: number): Promise<T> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_resolve, rejeitar) => {
    relogio = setTimeout(() => rejeitar(new TempoEsgotado()), ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(relogio));
}

function esperar(segundos: number | undefined): Record<string, string> {
  return segundos === undefined ? {} : { "Retry-After": String(Math.max(1, Math.ceil(segundos))) };
}

/** App-owned status for a failure. No body: an `<img>` never shows it and it never carries server text. */
function respostaDeFalha(falha: PainelFailure): Response {
  switch (falha.tipo) {
    case "naoAutenticado":
      return vazia(401);
    case "acessoNegado":
      return vazia(403);
    case "naoEncontrado":
    case "requisicaoInvalida":
      return vazia(404);
    case "limiteExcedido":
      return vazia(429, esperar(falha.segundos));
    case "servicoIndisponivel":
      return vazia(503, esperar(falha.segundos));
    default:
      return vazia(502);
  }
}

/**
 * Handler body for `GET /api/fotos/{id}`. The session check (`executarComSessaoSelada`:
 * in `api` mode the sealed cookie here and the bearer in the backend's photo route; in
 * demo mode the full check) is the first thing that runs, before the id is even looked
 * at, so a caller with no cookie or a dead seal learns nothing about the ids. A caller
 * with an authentic seal can tell the id format apart (an id the adapter refuses locally
 * gets 404 with no backend call, even when the backend session is dead; ADR-012). `proxy.ts`
 * is only optimistic.
 *
 * Status map: 401 no or dead session, 403 wrong role, 404 unknown or malformed id,
 * 429 backend rate limit, 503 backend unavailable (no free photo slot included), both with
 * `Retry-After` when the wait is known, 502 anything else (no connection, timeout, wrong
 * type, bytes that do not match the type, over the size cap, unexpected exception).
 */
export async function servirFoto(params: Promise<{ id: string }>): Promise<Response> {
  let resultado: Resultado<FotoBytes>;
  try {
    resultado = await executarComSessaoSelada(async (sessao) => {
      const { id } = await params;
      if (!ID_FOTO.test(id)) return falhou({ tipo: "naoEncontrado" });
      return comLimite(sessao.repositorio.foto(id), LIMITE_MS_FOTO);
    });
  } catch {
    // Timeout or an exception from the repository: nothing about it is shown.
    return vazia(502);
  }

  return responderComFoto(resultado);
}

/**
 * The browser answer for a photo the panel's server fetched (also the profile photo route): the
 * bytes with private, sandboxed headers, or the status of the failure. Never the backend's text.
 */
export function responderComFoto(resultado: Resultado<FotoBytes>): Response {
  if (!resultado.ok) return respostaDeFalha(resultado.falha);

  const foto = resultado.valor;
  if (
    foto.bytes.byteLength === 0 ||
    foto.bytes.byteLength > MAX_BYTES_FOTO ||
    !bytesCombinamComTipo(foto)
  ) {
    return vazia(502);
  }

  return new Response(foto.bytes, {
    status: 200,
    headers: {
      ...CABECALHOS_BASE,
      "Content-Type": foto.contentType,
      "Content-Length": String(foto.bytes.byteLength),
      "Content-Disposition": "inline",
    },
  });
}
