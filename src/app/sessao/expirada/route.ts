import { connection, NextResponse } from "next/server";

import { NOME_COOKIE, opcoesParaLimpar } from "@/server/session/cookie";

/**
 * Ends a session the backend refused (a 401 seen by a Server Component, which cannot
 * write cookies): clears the `__Host-` cookie and sends the browser to
 * `/entrar?expirou=1`. It lives outside `(painel)` so the stuck page can link to it.
 *
 * It deliberately does not call the DAL: it reads no panel data, calls no backend and
 * has one effect, removing the caller's own cookie (the same thing `proxy.ts` does for
 * a cookie that does not open). Worst case a forged link makes someone sign in again.
 * The caller must not prefetch it (use a plain `<a>`, never `next/link`).
 *
 * `connection()` makes the handler request-time under `cacheComponents`; otherwise
 * Next would prerender this constant response at build time and never clear anything.
 * The redirect is relative on purpose, so it does not depend on the host Next sees
 * behind the reverse proxy. 303 so any method ends in a GET of the login page.
 */
export async function GET(): Promise<NextResponse> {
  await connection();
  const resposta = new NextResponse(null, {
    status: 303,
    headers: { Location: "/entrar?expirou=1", "Cache-Control": "no-store" },
  });
  resposta.cookies.set(NOME_COOKIE, "", opcoesParaLimpar());
  return resposta;
}
