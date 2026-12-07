import { NextResponse, type NextRequest } from "next/server";

import { ConfigInvalidaError, obterConfig } from "@/server/config";
import { NOME_COOKIE, opcoesParaLimpar } from "@/server/session/cookie";
import { abrir } from "@/server/session/selo";

/**
 * OPTIMISTIC redirect only (spec AC-8, Next docs "proxy"): it never decides
 * access. The data access layer (`@/server/session/dal`) checks the session and
 * the role again in every page, layout, Server Action and Route Handler, and the
 * backend is the authority. Here nothing calls the backend.
 *
 * What it does:
 * - `/entrar` and `/convite` are public. With `?expirou=1` it also clears the cookie, but only
 *   when it is invalid or expired (a Server Component cannot), so the login page
 *   starts clean and a link cannot log out a valid session.
 * - Any other path without an authentic, unexpired cookie goes to `/entrar`
 *   (`?expirou=1` when a cookie existed). `/api/*` answers 401 instead.
 * - Server Action requests (`Next-Action` header) pass through: an action
 *   without a session answers `naoAutenticado` itself, before any backend call.
 * - Every response is `Cache-Control: no-store` (authenticated pages).
 * - An invalid environment lets the request through: the page shows the
 *   configuration error (AC-1).
 */

export const config = {
  // Everything but static assets. Server Functions run on their page's path.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

function semCache(resposta: NextResponse): NextResponse {
  resposta.headers.set("Cache-Control", "no-store");
  return resposta;
}

function ehRotaPublica(caminho: string): boolean {
  // `/convite`: the staff link page (invitation or new password); the token is in the fragment,
  // which never reaches the server.
  return caminho === "/entrar" || caminho.startsWith("/entrar/") || caminho === "/convite";
}

/** True only when the key is valid and the cookie is invalid or expired. */
function cookieNaoAbre(valor: string): boolean {
  let segredo: Uint8Array;
  try {
    segredo = obterConfig().chaveSessao;
  } catch (erro) {
    if (erro instanceof ConfigInvalidaError) return false;
    throw erro;
  }
  return !abrir(valor, segredo).ok;
}

function negar(request: NextRequest, haviaCookie: boolean): NextResponse {
  const { pathname } = request.nextUrl;
  let resposta: NextResponse;
  if (pathname.startsWith("/api/")) {
    resposta = new NextResponse(null, { status: 401 });
  } else {
    const destino = request.nextUrl.clone();
    destino.pathname = "/entrar";
    destino.search = haviaCookie ? "?expirou=1" : "";
    // 303 turns a non-GET into a GET of the login page.
    resposta = NextResponse.redirect(destino, 303);
  }
  if (haviaCookie) resposta.cookies.set(NOME_COOKIE, "", opcoesParaLimpar());
  return semCache(resposta);
}

export function proxy(request: NextRequest): NextResponse {
  const { pathname, searchParams } = request.nextUrl;
  const valor = request.cookies.get(NOME_COOKIE)?.value;

  if (ehRotaPublica(pathname)) {
    const resposta = semCache(NextResponse.next());
    // Only a cookie that does not open is cleared: a link to `?expirou=1` must not
    // log out a user whose session is valid. Without a usable key, do nothing.
    if (
      valor !== undefined &&
      searchParams.get("expirou") === "1" &&
      cookieNaoAbre(valor)
    ) {
      resposta.cookies.set(NOME_COOKIE, "", opcoesParaLimpar());
    }
    return resposta;
  }

  if (request.headers.has("next-action")) return semCache(NextResponse.next());

  if (valor === undefined) return negar(request, false);

  let segredo: Uint8Array;
  try {
    segredo = obterConfig().chaveSessao;
  } catch (erro) {
    if (erro instanceof ConfigInvalidaError) return semCache(NextResponse.next());
    throw erro;
  }
  if (!abrir(valor, segredo).ok) return negar(request, true);
  return semCache(NextResponse.next());
}
