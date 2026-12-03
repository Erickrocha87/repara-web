"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { ipDoCliente } from "@/server/api/ip-cliente";
import { obterConfig, type PainelConfig } from "@/server/config";
import { ID_TOKEN_DEMO } from "@/server/painel/dominio";
import { descreverErroDeConfiguracao } from "@/server/painel/erro-configuracao";
import type { Painel } from "@/server/painel/portas";
import { obterPainel } from "@/server/painel/repositorio";
import { gerarState, gerarVerificador, urlDeAutorizacao } from "@/server/oauth/google";
import {
  MAX_AGE_LOGIN_SEG,
  NOME_COOKIE,
  NOME_COOKIE_LOGIN,
  opcoesDoCookie,
  opcoesParaLimpar,
  segundosAteExpirar,
} from "@/server/session/cookie";
import { prepararSessao } from "@/server/session/preparar-sessao";
import { revogarSemBloquear } from "@/server/session/revogar";
import { abrir } from "@/server/session/selo";
import { selarLogin } from "@/server/session/selo-login";

import {
  estadoDeErro,
  estadoDeFalhaDeEntrada,
  estadoDeFalhaDeSenha,
  type EstadoEntrar,
} from "./estado";
import { lerCredenciais } from "./validacao";

/**
 * Sign-in start and sign-out Server Actions (spec AC-18, AC-20). Next only accepts
 * POST for them and compares `Origin` with `Host`, which is why the Google button
 * is an action and not a link. Nothing here logs, and no message carries server
 * text, a token, an e-mail, the OAuth state, a verifier or a code.
 *
 * `api` mode: asks the backend for a nonce, seals `{state, verificador, vinculo}`
 * in the short-lived login cookie and redirects the browser to Google; the rest
 * happens in the Route Handler `/entrar/google/retorno`. Demo mode: the same port
 * calls, but no contact with Google, and the session is created right here.
 */

type Contexto = { config: PainelConfig; painel: Painel };

/** Config and panel, or `undefined` for a configuration problem (the page shows it, AC-1). */
async function carregar(): Promise<Contexto | undefined> {
  try {
    const config = obterConfig();
    return { config, painel: await obterPainel() };
  } catch (causa) {
    if (descreverErroDeConfiguracao(causa) === undefined) throw causa;
    return undefined;
  }
}

/** "Entrar com Google" (or "Entrar", in demo mode). Returns only on failure. */
export async function entrarComGoogle(): Promise<EstadoEntrar> {
  const jar = await cookies(); // dynamic data first (obterPainel contract)
  const cabecalhos = await headers();
  const contexto = await carregar();
  if (contexto === undefined) return estadoDeErro("indisponivel");
  const { config, painel } = contexto;
  const ip = ipDoCliente(cabecalhos, config.ipCliente);

  if (painel.modo === "demo") {
    const inicio = await painel.autenticacao.iniciar(ip);
    if (!inicio.ok) return estadoDeFalhaDeEntrada(inicio.falha);
    const resposta = await painel.autenticacao.entrar(
      { idToken: ID_TOKEN_DEMO, vinculo: inicio.valor.vinculo },
      ip,
    );
    if (!resposta.ok) return estadoDeFalhaDeEntrada(resposta.falha);
    const preparada = await prepararSessao({
      painel,
      segredo: config.chaveSessao,
      sessao: resposta.valor,
      cookieAtual: jar.get(NOME_COOKIE)?.value,
    });
    if (!preparada.ok) return estadoDeErro(preparada.causa);
    jar.set(NOME_COOKIE, preparada.valor, opcoesDoCookie(preparada.maxAge));
    redirect("/demandas");
  }

  // `api` mode without the Google client configured: sign-in cannot work.
  if (config.google === undefined) return estadoDeErro("indisponivel");

  const inicio = await painel.autenticacao.iniciar(ip);
  if (!inicio.ok) return estadoDeFalhaDeEntrada(inicio.falha);

  const agora = new Date();
  const segundosDoNonce = segundosAteExpirar(inicio.valor.expiraEm, agora);
  if (segundosDoNonce === undefined) return estadoDeErro("indisponivel");
  const maxAge = Math.min(MAX_AGE_LOGIN_SEG, segundosDoNonce);

  const state = gerarState();
  const verificador = gerarVerificador();
  jar.set(
    NOME_COOKIE_LOGIN,
    selarLogin(
      {
        state,
        verificador,
        vinculo: inicio.valor.vinculo,
        expiraEmSeg: Math.floor(agora.getTime() / 1000) + maxAge,
      },
      config.chaveSessao,
    ),
    opcoesDoCookie(maxAge),
  );
  redirect(
    urlDeAutorizacao({
      google: config.google,
      nonce: inicio.valor.nonce,
      state,
      verificador,
    }),
  );
}

/**
 * "Entrar" with e-mail and password (spec login e-mail/senha, AC-14, AC-15, AC-18). Invalid
 * fields are refused without a request. E-mail and password travel only in the POST body of
 * this action and of the backend call; they are never logged, put in a URL or cookie, or
 * returned in the state (the state carries app-owned text only). Returns only on failure.
 */
export async function entrarComSenha(
  _anterior: EstadoEntrar,
  formulario: FormData,
): Promise<EstadoEntrar> {
  const jar = await cookies(); // dynamic data first (obterPainel contract)
  const cabecalhos = await headers();
  const credenciais = lerCredenciais(formulario.get("email"), formulario.get("senha"));
  if (!credenciais.ok) return credenciais.estado;
  const contexto = await carregar();
  if (contexto === undefined) return estadoDeErro("indisponivel");
  const { config, painel } = contexto;
  const ip = ipDoCliente(cabecalhos, config.ipCliente);

  const resposta = await painel.autenticacao.entrarComSenha(credenciais.valor, ip);
  if (!resposta.ok) return estadoDeFalhaDeSenha(resposta.falha);
  const preparada = await prepararSessao({
    painel,
    segredo: config.chaveSessao,
    sessao: resposta.valor,
    cookieAtual: jar.get(NOME_COOKIE)?.value,
  });
  // The Google wording ("sua conta Google") does not fit here: a refused role is a refusal.
  if (!preparada.ok) {
    return estadoDeErro(preparada.causa === "naoAutorizado" ? "credenciais" : preparada.causa);
  }
  jar.set(NOME_COOKIE, preparada.valor, opcoesDoCookie(preparada.maxAge));
  redirect("/demandas");
}

/**
 * "Sair" (AC-9, AC-20): revokes on the backend without blocking (5 s), with ONE more
 * attempt through `after()` when it fails; always clears the cookie; goes to /entrar.
 */
export async function sair(): Promise<void> {
  const jar = await cookies();
  try {
    const segredo = obterConfig().chaveSessao;
    const aberto = abrir(jar.get(NOME_COOKIE)?.value, segredo);
    if (aberto.ok) {
      const painel = await obterPainel();
      await revogarSemBloquear(painel, aberto.conteudo.token, { novaTentativa: true });
    }
  } catch (causa) {
    // An invalid environment must not trap the user in a session: only that is tolerated.
    if (descreverErroDeConfiguracao(causa) === undefined) throw causa;
  }
  jar.set(NOME_COOKIE, "", opcoesParaLimpar());
  redirect("/entrar");
}
