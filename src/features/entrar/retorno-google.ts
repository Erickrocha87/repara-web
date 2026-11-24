import "server-only";

import { ipDoCliente } from "@/server/api/ip-cliente";
import { obterConfig } from "@/server/config";
import { descreverErroDeConfiguracao } from "@/server/painel/erro-configuracao";
import { obterPainel } from "@/server/painel/repositorio";
import {
  codigoPareceValido,
  textosIguais,
  trocarCodigo,
} from "@/server/oauth/google";
import { prepararSessao } from "@/server/session/preparar-sessao";
import { abrirLogin } from "@/server/session/selo-login";

import { causaDeFalhaDeEntrada, destinoDeErro, type CausaDaEntrada } from "./estado";

/**
 * Return leg of the Google sign-in (spec AC-18, AC-19), called by the Route Handler
 * `/entrar/google/retorno` after Google redirects the browser back with `code` and
 * `state`. It decides where to send the browser and whether a session cookie is to
 * be written; the handler always clears the login cookie, so a `code` can be used
 * once from this browser and a replay of the URL finds no login cookie.
 *
 * Checks, in order (each failure is "tente novamente", never Google's or the
 * backend's text): the sealed login cookie opens and is not expired; `state` equals
 * the sealed one in constant time (login CSRF: a `code` that this browser did not
 * ask for is refused); no `error` from Google; a well formed `code`; the code
 * exchange (5 s, no redirect, client secret only in the request body); the backend
 * sign-in with the ID token and the sealed `vinculo`; the role; the sealed session.
 * Nothing is logged.
 */

export type EntradaDoRetorno = {
  url: URL;
  /** Value of the login cookie, if the browser sent one. */
  cookieLogin: string | undefined;
  /** Value of the current session cookie, if any (revoked when a new session starts). */
  cookieSessao: string | undefined;
  cabecalhos: Pick<Headers, "get">;
};

export type ResultadoDoRetorno = {
  /** Always an internal path, built here. */
  destino: string;
  /** Present only on success: the sealed session cookie value and its `Max-Age`. */
  sessao?: { valor: string; maxAge: number };
};

export const DESTINO_APOS_ENTRAR = "/demandas";

function falha(causa: CausaDaEntrada, segundos?: number): ResultadoDoRetorno {
  return { destino: destinoDeErro(causa, segundos) };
}

export async function tratarRetornoGoogle(
  entrada: EntradaDoRetorno,
  executar: typeof fetch = fetch,
): Promise<ResultadoDoRetorno> {
  let config: ReturnType<typeof obterConfig>;
  let painel: Awaited<ReturnType<typeof obterPainel>>;
  try {
    config = obterConfig();
    painel = await obterPainel();
  } catch (causa) {
    if (descreverErroDeConfiguracao(causa) === undefined) throw causa;
    return falha("indisponivel");
  }

  const login = abrirLogin(entrada.cookieLogin, config.chaveSessao);
  if (!login.ok) return falha("tenteNovamente");

  const state = entrada.url.searchParams.get("state");
  if (state === null || !textosIguais(state, login.conteudo.state)) {
    return falha("tenteNovamente");
  }
  // The user cancelled or Google refused: the text of `error` is never shown.
  if (entrada.url.searchParams.has("error")) return falha("tenteNovamente");

  const code = entrada.url.searchParams.get("code");
  if (!codigoPareceValido(code)) return falha("tenteNovamente");

  if (config.google === undefined) return falha("indisponivel");
  const idToken = await trocarCodigo(
    { google: config.google, code, verificador: login.conteudo.verificador },
    executar,
  );
  if (idToken === undefined) return falha("tenteNovamente");

  const resposta = await painel.autenticacao.entrar(
    { idToken, vinculo: login.conteudo.vinculo },
    ipDoCliente(entrada.cabecalhos, config.ipCliente),
  );
  if (!resposta.ok) {
    const { causa, segundos } = causaDeFalhaDeEntrada(resposta.falha);
    return falha(causa, segundos);
  }

  const preparada = await prepararSessao({
    painel,
    segredo: config.chaveSessao,
    sessao: resposta.valor,
    cookieAtual: entrada.cookieSessao,
  });
  if (!preparada.ok) return falha(preparada.causa);
  return {
    destino: DESTINO_APOS_ENTRAR,
    sessao: { valor: preparada.valor, maxAge: preparada.maxAge },
  };
}
