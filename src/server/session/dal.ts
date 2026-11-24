import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { falhou, type PainelFailure, type Resultado } from "@/server/api/falhas";
import { obterConfig } from "@/server/config";
import { papelPermitidoNoPainel, type Gestor } from "@/server/painel/dominio";
import {
  descreverErroDeConfiguracao,
  type ErroDeConfiguracaoPainel,
} from "@/server/painel/erro-configuracao";
import type {
  AdministracaoServidores,
  Painel,
  PainelRepositorio,
} from "@/server/painel/portas";
import { obterPainel } from "@/server/painel/repositorio";

import { NOME_COOKIE, opcoesParaLimpar } from "./cookie";
import { abrir, type ConteudoSessao } from "./selo";

/**
 * Data access layer (spec AC-8, "Sessão e acesso"). Every page, layout, Server
 * Action and Route Handler that touches panel data goes through this file. It
 * checks the session AND the role on the server on each call: `proxy.ts` is only
 * an optimistic redirect and is never relied on for security.
 *
 * The backend token never leaves this module: callers get `{ gestor, modo,
 * repositorio }` where `repositorio` is already bound to the token.
 *
 * Cookie rules (`cookies()`): a Server Component cannot write cookies. So the
 * page flavor (`getGestorAtual`) only redirects; the action flavor
 * (`executarComSessao`, `sessaoParaAcao`, usable in Server Actions and Route
 * Handlers) also clears the cookie when the session is dead.
 */

export type SessaoPainel = {
  gestor: Gestor;
  modo: Painel["modo"];
  /** Bound to the session token. Never serialize it into props. */
  repositorio: PainelRepositorio;
  /**
   * Staff administration bound to the session token (PW5). A function so the port is only
   * built by the code that needs it, which must check the role first (`ehAdministrador`,
   * `executarComoAdministrador`).
   */
  administracao: () => AdministracaoServidores;
};

export type FalhaDeSessao =
  /** No cookie: nothing was sent to the backend. */
  | { motivo: "semSessao" }
  /** Tampered, other key or malformed cookie. */
  | { motivo: "invalida" }
  /** Authentic cookie past its expiry. */
  | { motivo: "expirada" }
  /** The backend refused the token (401). */
  | { motivo: "naoAutenticado" }
  /** Valid session without the required role (or the backend said 403). */
  | { motivo: "acessoNegado" }
  /** The backend could not answer; the session may still be good. */
  | { motivo: "indisponivel"; falha: PainelFailure }
  | { motivo: "configuracao"; erro: ErroDeConfiguracaoPainel };

export type ResultadoSessao =
  | { ok: true; sessao: SessaoPainel }
  | { ok: false; falha: FalhaDeSessao };

/**
 * Valid session, wrong role. In production RSC masks `message` and `name` of
 * errors that reach an error boundary, so there is no `error.tsx` for this: the
 * caller (`sessaoOuTela` in `features/shell`) catches it and renders the pt-BR screen.
 */
export class AcessoNegadoError extends Error {
  constructor() {
    super("Você não tem permissão para esta ação.");
    this.name = "AcessoNegadoError";
  }
}

/**
 * The backend could not confirm the session. Carries only the failure kind.
 * Caught by `sessaoOuTela` (same reason as `AcessoNegadoError`).
 */
export class SessaoIndisponivelError extends Error {
  constructor(readonly tipo: PainelFailure["tipo"]) {
    super("Não foi possível confirmar a sessão agora. Tente em instantes.");
    this.name = "SessaoIndisponivelError";
  }
}

/** Core check. Reads the cookie first (dynamic data), then the panel, then the backend. */
async function verificar(): Promise<ResultadoSessao> {
  const jar = await cookies();

  let painel: Painel;
  let segredo: Uint8Array;
  try {
    segredo = obterConfig().chaveSessao;
    painel = await obterPainel();
  } catch (erro) {
    const descricao = descreverErroDeConfiguracao(erro);
    if (descricao === undefined) throw erro;
    return { ok: false, falha: { motivo: "configuracao", erro: descricao } };
  }

  const valor = jar.get(NOME_COOKIE)?.value;
  if (valor === undefined) return { ok: false, falha: { motivo: "semSessao" } };
  const aberto = abrir(valor, segredo);
  if (!aberto.ok) return { ok: false, falha: { motivo: aberto.motivo } };

  const { token } = aberto.conteudo;
  const atual = await painel.autenticacao.gestorAtual(token);
  if (!atual.ok) {
    switch (atual.falha.tipo) {
      case "naoAutenticado":
        return { ok: false, falha: { motivo: "naoAutenticado" } };
      case "acessoNegado":
        return { ok: false, falha: { motivo: "acessoNegado" } };
      default:
        return { ok: false, falha: { motivo: "indisponivel", falha: atual.falha } };
    }
  }
  // Roles SERVIDOR_PUBLICO and ADMINISTRADOR only (assumption A2).
  if (!papelPermitidoNoPainel(atual.valor.papel)) {
    return { ok: false, falha: { motivo: "acessoNegado" } };
  }
  return {
    ok: true,
    sessao: {
      gestor: { nome: atual.valor.nome, papel: atual.valor.papel },
      modo: painel.modo,
      repositorio: painel.repositorioPara(token),
      administracao: () => painel.administracaoPara(token),
    },
  };
}

/** Whether the manager may use the staff administration (role from the backend, not the cookie). */
export function ehAdministrador(gestor: Pick<Gestor, "papel">): boolean {
  return gestor.papel === "ADMINISTRADOR";
}

// Pages and layouts of one render share the answer (one backend call per render).
const verificarNaRenderizacao = cache(verificar);

/** Result form for layouts that must render something for a configuration error. */
export function lerSessaoPainel(): Promise<ResultadoSessao> {
  return verificarNaRenderizacao();
}

/**
 * For pages and layouts: the session, or a redirect/throw. Never returns for a
 * failure. A dead session goes to `/entrar` (`?expirou=1` when there was one);
 * a wrong role throws `AcessoNegadoError` (no redirect: `/entrar` sends logged-in
 * users to `/demandas`, which would loop) and does not log out. Both thrown
 * errors are meant to be caught by `sessaoOuTela` (`features/shell`), which
 * renders the pt-BR screens; do not call this directly from a page without it.
 */
export async function getGestorAtual(): Promise<SessaoPainel> {
  const resultado = await verificarNaRenderizacao();
  if (resultado.ok) return resultado.sessao;
  return falharNaPagina(resultado.falha);
}

function falharNaPagina(falha: FalhaDeSessao): never {
  switch (falha.motivo) {
    case "semSessao":
      return redirect("/entrar");
    case "invalida":
    case "expirada":
    case "naoAutenticado":
      return redirect("/entrar?expirou=1");
    case "acessoNegado":
      throw new AcessoNegadoError();
    case "indisponivel":
      throw new SessaoIndisponivelError(falha.falha.tipo);
    case "configuracao":
      throw new Error("A configuração do painel é inválida.");
  }
}

/** Clears the session cookie. Server Actions and Route Handlers only. */
export async function limparCookieDeSessao(): Promise<void> {
  (await cookies()).set(NOME_COOKIE, "", opcoesParaLimpar());
}

/**
 * The authentic, unexpired cookie content, or `undefined`. Throws
 * `ConfigInvalidaError` when the environment is invalid. For logout and re-login
 * (server only: it exposes the backend token).
 */
export async function lerSessaoSelada(): Promise<ConteudoSessao | undefined> {
  const jar = await cookies();
  const aberto = abrir(jar.get(NOME_COOKIE)?.value, obterConfig().chaveSessao);
  return aberto.ok ? aberto.conteudo : undefined;
}

/** Whether a failure means the cookie should be removed (never for 403 or an outage). */
function sessaoMorta(falha: FalhaDeSessao): boolean {
  return (
    falha.motivo === "invalida" ||
    falha.motivo === "expirada" ||
    falha.motivo === "naoAutenticado"
  );
}

/** App-owned failure for a Server Action or Route Handler (AC-8). */
export function falhaDeSessaoParaFalha(falha: FalhaDeSessao): PainelFailure {
  switch (falha.motivo) {
    case "semSessao":
    case "invalida":
    case "expirada":
    case "naoAutenticado":
      return { tipo: "naoAutenticado" };
    case "acessoNegado":
      return { tipo: "acessoNegado" };
    case "indisponivel":
      return falha.falha;
    case "configuracao":
      return { tipo: "servidor" };
  }
}

/**
 * Session check for Server Actions and Route Handlers: not cached, and a dead
 * session also clears the cookie. A missing cookie answers without any backend call.
 */
export async function sessaoParaAcao(): Promise<ResultadoSessao> {
  const resultado = await verificar();
  if (!resultado.ok && sessaoMorta(resultado.falha)) await limparCookieDeSessao();
  return resultado;
}

/**
 * Like `executarComSessao`, but only for an administrator: any other role gets `acessoNegado`
 * and `fn` (hence the backend) is never called. The role is the one the backend just confirmed
 * (`gestorAtual` runs on every call), never the sealed cookie's copy.
 */
export function executarComoAdministrador<T>(
  fn: (sessao: SessaoPainel) => Promise<Resultado<T>>,
): Promise<Resultado<T>> {
  return executarComSessao((sessao) =>
    ehAdministrador(sessao.gestor) ? fn(sessao) : Promise.resolve(falhou({ tipo: "acessoNegado" })),
  );
}

/**
 * Runs a mutation or read for the current manager. Without a valid session it
 * returns `naoAutenticado` and `fn` (hence the backend) is never called. A 401
 * from the backend during `fn` clears the cookie too (AC-8); a 403 does not log out.
 */
export async function executarComSessao<T>(
  fn: (sessao: SessaoPainel) => Promise<Resultado<T>>,
): Promise<Resultado<T>> {
  const sessao = await sessaoParaAcao();
  if (!sessao.ok) return falhou(falhaDeSessaoParaFalha(sessao.falha));
  const resultado = await fn(sessao.sessao);
  if (!resultado.ok && resultado.falha.tipo === "naoAutenticado") {
    await limparCookieDeSessao();
  }
  return resultado;
}
