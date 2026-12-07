"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { ipDoCliente } from "@/server/api/ip-cliente";
import { obterConfig, type PainelConfig } from "@/server/config";
import { descreverErroDeConfiguracao } from "@/server/painel/erro-configuracao";
import type { Painel } from "@/server/painel/portas";
import { obterPainel } from "@/server/painel/repositorio";
import { NOME_COOKIE, opcoesDoCookie, opcoesParaLimpar } from "@/server/session/cookie";
import { prepararSessao } from "@/server/session/preparar-sessao";
import { revogarSemBloquear } from "@/server/session/revogar";
import { abrir } from "@/server/session/selo";

import { estadoDeErro, estadoDeFalhaDeSenha, type EstadoEntrar } from "./estado";
import { lerCredenciais } from "./validacao";

/**
 * Sign-in and sign-out Server Actions (spec AC-18, AC-20). Next only accepts POST for them and
 * compares `Origin` with `Host`. Nothing here logs, and no message carries server text, a token,
 * an e-mail or a password. Staff sign in with e-mail and password only: access is by invitation
 * (ADR-021); the Google sign-in was removed from the panel.
 */

/** Demo credentials: the demo adapter accepts any e-mail with "@" and a non-empty password. */
const EMAIL_DEMO = "gestora.ficticia@exemplo.test";
const SENHA_DEMO = "demonstracao";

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

/**
 * "Entrar (demonstração)": demo mode only, signs in the fictional manager through the demo
 * password sign-in (no field to fill). In `api` mode it does nothing but answer "unavailable".
 * Returns only on failure.
 */
export async function entrarNaDemonstracao(): Promise<EstadoEntrar> {
  const jar = await cookies(); // dynamic data first (obterPainel contract)
  const contexto = await carregar();
  if (contexto === undefined) return estadoDeErro("indisponivel");
  const { config, painel } = contexto;
  if (painel.modo !== "demo") return estadoDeErro("indisponivel");

  const resposta = await painel.autenticacao.entrarComSenha(
    { email: EMAIL_DEMO, senha: SENHA_DEMO },
    undefined,
  );
  if (!resposta.ok) return estadoDeFalhaDeSenha(resposta.falha);
  const preparada = await prepararSessao({
    painel,
    segredo: config.chaveSessao,
    sessao: resposta.valor,
    cookieAtual: jar.get(NOME_COOKIE)?.value,
  });
  if (!preparada.ok) {
    return estadoDeErro(preparada.causa === "naoAutorizado" ? "credenciais" : preparada.causa);
  }
  jar.set(NOME_COOKIE, preparada.valor, opcoesDoCookie(preparada.maxAge));
  redirect("/demandas");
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
