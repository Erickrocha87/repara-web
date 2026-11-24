import { cookies, headers } from "next/headers";
import { connection, NextResponse } from "next/server";

import { tratarRetornoGoogle } from "@/features/entrar/retorno-google";
import {
  NOME_COOKIE,
  NOME_COOKIE_LOGIN,
  opcoesDoCookie,
  opcoesParaLimpar,
} from "@/server/session/cookie";

/**
 * Return URL registered at Google for the panel sign-in (spec AC-18). It is public
 * on purpose (`/entrar/*`): Google sends the browser here, a cross-site top-level
 * navigation, so the `SameSite=Lax` login cookie comes back with it. It reads no
 * panel data; its one effect is to turn a valid, one-use sign-in into a session
 * cookie. The login cookie is cleared on EVERY answer, so the `code` cannot be
 * replayed from this browser. The redirect is relative and to a fixed path
 * (`tratarRetornoGoogle`), never to anything taken from the request.
 *
 * `connection()` makes the handler request-time under `cacheComponents`.
 */
export async function GET(pedido: Request): Promise<NextResponse> {
  await connection();
  const jar = await cookies(); // dynamic data first (obterPainel contract)
  let resultado: Awaited<ReturnType<typeof tratarRetornoGoogle>>;
  try {
    resultado = await tratarRetornoGoogle({
      url: new URL(pedido.url),
      cookieLogin: jar.get(NOME_COOKIE_LOGIN)?.value,
      cookieSessao: jar.get(NOME_COOKIE)?.value,
      cabecalhos: await headers(),
    });
  } catch {
    // Any unexpected failure: no detail is logged or shown, and the login cookie is
    // still cleared, so the sign-in cannot be replayed from this browser.
    resultado = { destino: "/entrar?erro=indisponivel" };
  }

  const resposta = new NextResponse(null, {
    status: 303,
    headers: { Location: resultado.destino, "Cache-Control": "no-store" },
  });
  resposta.cookies.set(NOME_COOKIE_LOGIN, "", opcoesParaLimpar());
  if (resultado.sessao !== undefined) {
    resposta.cookies.set(NOME_COOKIE, resultado.sessao.valor, opcoesDoCookie(resultado.sessao.maxAge));
  }
  return resposta;
}
