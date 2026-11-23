import "server-only";

import { falhou, type PainelFailure, type Resultado } from "@/server/api/falhas";
import { executarComSessao } from "@/server/session/dal";

import type { FotoBytes } from "./dominio";

/**
 * Photo proxy of the panel (spec T9, AC-8, AC-18, "Fotos de cidadãos"). The browser
 * asks `/api/fotos/{id}` and gets the bytes through the Next server with the manager's
 * session; it never sees a backend URL, a token or a pre-signed link.
 *
 * Everything goes through the repository port (`sessao.repositorio.foto`), so this file
 * works the same for the demo and for the HTTP adapter (T15) and never imports either.
 * The port receives only an id that passed `ID_FOTO`; building the backend path from it
 * is the adapter's job and it may only append it to its own fixed route.
 */

/**
 * Accepted image ids: 1 to 64 of letters, digits, `-` and `_`, starting alphanumeric.
 * No dot, slash, backslash, percent, colon or whitespace, so a forged id cannot be a path
 * (`..`, `%2e%2e`, `a/b`), another host or a query. The real id format is UNKNOWN (B4);
 * widen this only with the published contract.
 */
export const ID_FOTO = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

/** Photos are re-encoded by the backend; each is at most 10 MiB there (API_CONTRACT). 16 MiB is a ceiling, not an expectation. */
export const MAX_BYTES_FOTO = 16 * 1024 * 1024;

/** Longest wait for the repository. */
export const LIMITE_MS_FOTO = 10_000;

const TIPOS_PERMITIDOS: ReadonlySet<string> = new Set(["image/jpeg", "image/png"]);

const CABECALHOS_BASE = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  // The answer depends on the session cookie; a shared cache must never reuse it for another caller.
  Vary: "Cookie",
} as const;

function vazia(status: number, extra: Record<string, string> = {}): Response {
  return new Response(null, { status, headers: { ...CABECALHOS_BASE, ...extra } });
}

function comecaCom(bytes: Uint8Array, assinatura: readonly number[]): boolean {
  return assinatura.every((valor, indice) => bytes[indice] === valor);
}

/** Whether the bytes really are what the declared type says (JPEG `FF D8 FF`, PNG signature). */
function bytesCombinamComTipo(foto: FotoBytes): boolean {
  switch (foto.contentType) {
    case "image/jpeg":
      return comecaCom(foto.bytes, [0xff, 0xd8, 0xff]);
    case "image/png":
      return comecaCom(foto.bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    default:
      return false;
  }
}

class TempoEsgotado extends Error {}

function comLimite<T>(promessa: Promise<T>, ms: number): Promise<T> {
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_resolve, rejeitar) => {
    relogio = setTimeout(() => rejeitar(new TempoEsgotado()), ms);
  });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(relogio));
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
      return vazia(
        429,
        falha.segundos === undefined ? {} : { "Retry-After": String(Math.max(1, Math.ceil(falha.segundos))) },
      );
    default:
      return vazia(502);
  }
}

/**
 * Handler body for `GET /api/fotos/{id}`. The session check (`executarComSessao`) is
 * the first thing that runs, before the id is even looked at, so an unauthenticated
 * caller learns nothing about which ids are valid. `proxy.ts` is only optimistic.
 *
 * Status map: 401 no or dead session, 403 wrong role, 404 unknown or malformed id,
 * 429 backend rate limit, 502 anything else (backend down, timeout, wrong type, bytes that
 * do not match the type, over the size cap, unexpected exception).
 */
export async function servirFoto(params: Promise<{ id: string }>): Promise<Response> {
  let resultado: Resultado<FotoBytes>;
  try {
    resultado = await executarComSessao(async (sessao) => {
      const { id } = await params;
      if (!ID_FOTO.test(id)) return falhou({ tipo: "naoEncontrado" });
      return comLimite(sessao.repositorio.foto(id), LIMITE_MS_FOTO);
    });
  } catch {
    // Timeout or an exception from the repository: nothing about it is shown.
    return vazia(502);
  }

  if (!resultado.ok) return respostaDeFalha(resultado.falha);

  const foto = resultado.valor;
  if (
    !TIPOS_PERMITIDOS.has(foto.contentType) ||
    foto.bytes.byteLength === 0 ||
    foto.bytes.byteLength > MAX_BYTES_FOTO ||
    !bytesCombinamComTipo(foto)
  ) {
    return vazia(502);
  }

  // A copy backed by a plain ArrayBuffer: a valid body whatever the repository returned.
  const corpo = new Uint8Array(foto.bytes);
  return new Response(corpo, {
    status: 200,
    headers: {
      ...CABECALHOS_BASE,
      "Content-Type": foto.contentType,
      "Content-Length": String(corpo.byteLength),
      "Content-Disposition": "inline",
      // Opened on its own, the image can run nothing, and only this site may embed it.
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
