import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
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
  PerfilGestor,
} from "@/server/painel/portas";
import { obterPainel } from "@/server/painel/repositorio";

import { NOME_COOKIE, opcoesParaLimpar } from "./cookie";
import { abrir, type ConteudoSessao } from "./selo";

/**
 * Data access layer (spec AC-8, "Sessão e acesso"). Every page, layout, Server
 * Action and Route Handler that touches panel data goes through this file. It
 * checks the session AND the role on the server on each call: `proxy.ts` is only
 * an optimistic redirect and is never relied on for security. The one exception to
 * "asks the backend on each call" is `executarComSessaoSelada` (photo route only).
 *
 * The backend token never leaves this module: callers get `{ gestor, modo,
 * repositorio }` where `repositorio` is already bound to the token.
 *
 * Cookie rules (`cookies()`): a Server Component cannot write cookies. So the
 * page flavor (`getGestorAtual`) only redirects; the action flavor
 * (`executarComSessao`, `sessaoParaAcao`, usable in Server Actions and Route
 * Handlers) also clears the cookie when the session is dead.
 *
 * Request time only: every entry point awaits `connection()` (from `next/server`)
 * right after `cookies()` and before the config, the panel (`obterPainel`) and the
 * seal check (`abrir`, which reads the clock). With Cache Components and
 * `partialPrefetching`, a runtime prerender of the App Shell resolves `cookies()`,
 * so `cookies()` alone does not stop the prerender before `new Date()`; `connection()`
 * suspends there (the caller's Suspense fallback is shown) and resolves only for a
 * real request (pages and layouts at runtime, Server Actions, Route Handlers). So no
 * session data and no backend call ever enter a prefetch. Never call this module from
 * `"use cache"`, `"use cache: private"` or `after()`: `connection()` throws there.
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
  /** The caller's own profile bound to the session token (V19). */
  perfil: () => PerfilGestor;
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

/** A cookie that opened locally. Holds the backend token: it never leaves this module. */
type CookieAberto =
  | { ok: true; painel: Painel; conteudo: ConteudoSessao }
  | { ok: false; falha: FalhaDeSessao };

/**
 * Local half of the check, with no backend call: reads the cookie first (dynamic
 * data), waits for a real request (`connection()`), then the config and the panel,
 * then opens the seal.
 */
async function abrirCookieDeSessao(): Promise<CookieAberto> {
  const jar = await cookies();
  // Request time only: nothing below (backend, clock) may run in a prerender.
  await connection();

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
  return { ok: true, painel, conteudo: aberto.conteudo };
}

/** Core check: the cookie (`abrirCookieDeSessao`), then the backend and the role. */
async function verificar(): Promise<ResultadoSessao> {
  const aberto = await abrirCookieDeSessao();
  if (!aberto.ok) return aberto;

  const { painel } = aberto;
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
      perfil: () => painel.perfilPara(token),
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
  // Request time only: `abrir` reads the clock.
  await connection();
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
  return limparSeTokenRecusado(await fn(sessao.sessao));
}

/** A 401 from the backend during an operation means the session is dead (AC-8). */
async function limparSeTokenRecusado<T>(resultado: Resultado<T>): Promise<Resultado<T>> {
  if (!resultado.ok && resultado.falha.tipo === "naoAutenticado") {
    await limparCookieDeSessao();
  }
  return resultado;
}

/**
 * Session check WITHOUT the per-call `gestorAtual` (`GET /gestor/me`) in `api` mode
 * (spec WD-A16). ONLY the photo route (`server/painel/fotos.ts`) may use it, and a
 * test enforces that: never use it for a page, a Server Action or a mutation.
 *
 * It is acceptable there because `fn` makes a backend call that checks the same
 * bearer (`GET /gestor/imagens/{id}`). What still stops a bad session in `api` mode:
 * - no cookie: `naoAutenticado`, no backend call, cookie untouched;
 * - forged, tampered, other key, garbage or oversize seal, or one past its expiry:
 *   `naoAutenticado`, no backend call, cookie cleared;
 * - sealed role outside the panel roles: `acessoNegado`, no backend call, cookie kept
 *   (the sealed role only refuses early, it never grants anything);
 * - authentic seal whose backend session is dead (logout, idle, eviction, role change,
 *   deactivation): the backend answers 401 to `fn`, and the cookie is cleared;
 * - a resource the manager may not see, or a backend outage: the answer of `fn`,
 *   cookie kept.
 *
 * What is lost: the panel's own second liveness check. If the backend call made by
 * `fn` stopped validating the bearer, the panel would not notice.
 *
 * Demo mode has no backend to enforce the session, so it runs the full check
 * (`executarComSessao`). `fn` gets only the bound repository, never the token, the
 * manager or the administration port.
 */
export async function executarComSessaoSelada<T>(
  fn: (acesso: Pick<SessaoPainel, "repositorio">) => Promise<Resultado<T>>,
): Promise<Resultado<T>> {
  const aberto = await abrirCookieDeSessao();
  if (!aberto.ok) {
    if (sessaoMorta(aberto.falha)) await limparCookieDeSessao();
    return falhou(falhaDeSessaoParaFalha(aberto.falha));
  }
  const { painel, conteudo } = aberto;
  // Anything other than `api` gets the full check.
  if (painel.modo !== "api") {
    return executarComSessao(({ repositorio }) => fn({ repositorio }));
  }
  if (!papelPermitidoNoPainel(conteudo.gestor.papel)) return falhou({ tipo: "acessoNegado" });
  return limparSeTokenRecusado(await fn({ repositorio: painel.repositorioPara(conteudo.token) }));
}
