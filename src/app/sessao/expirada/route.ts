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
 *
 * Forced logout (security review T9): a page of another site can link or redirect here
 * and end the session without a click on the panel. A request that the browser marks
 * `Sec-Fetch-Site: cross-site` (or `same-site`, a sibling host) is therefore NOT acted
 * on: it gets a 303 to `/demandas`, with no cookie change. The header is absent for
 * old browsers and non-browser clients, which are let through (they are not the
 * attack: a forged request needs a browser carrying the victim's cookie). The panel's
 * own link sends `same-origin`, a typed or bookmarked URL sends `none`.
 */
export async function GET(pedido: Request): Promise<NextResponse> {
  await connection();
  const origem = pedido.headers.get("sec-fetch-site");
  if (origem === "cross-site" || origem === "same-site") {
    return new NextResponse(null, {
      status: 303,
      headers: { Location: "/demandas", "Cache-Control": "no-store" },
    });
  }
  const resposta = new NextResponse(null, {
    status: 303,
    headers: { Location: "/entrar?expirou=1", "Cache-Control": "no-store" },
  });
  resposta.cookies.set(NOME_COOKIE, "", opcoesParaLimpar());
  return resposta;
}
