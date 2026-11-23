"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { obterConfig } from "@/server/config";
import type { TokenSessao } from "@/server/painel/dominio";
import { descreverErroDeConfiguracao } from "@/server/painel/erro-configuracao";
import type { Painel } from "@/server/painel/portas";
import { obterPainel } from "@/server/painel/repositorio";
import {
  NOME_COOKIE,
  opcoesDoCookie,
  opcoesParaLimpar,
  segundosAteExpirar,
} from "@/server/session/cookie";
import { PAPEL_EXIGIDO } from "@/server/session/dal";
import { abrir, selar, SessaoGrandeDemaisError } from "@/server/session/selo";

import {
  estadoDeFalhaDeEntrada,
  MSG_CREDENCIAIS,
  MSG_INDISPONIVEL,
  MSG_VALIDACAO,
  type EstadoEntrar,
} from "./estado";

/**
 * Login and logout Server Actions (spec AC-7, AC-9, AC-10, T5). Next only
 * accepts POST for them and compares `Origin` with `Host`. Nothing here logs,
 * and no message carries server text, a token, an e-mail or a password.
 */

const MAX_EMAIL = 254;
const MAX_SENHA = 256;
const ESPERA_MAXIMA_LOGOUT_MS = 5_000;
const FORMATO_EMAIL = /^[^\s@]+@[^\s@]+$/;

type Entrada = { ok: true; email: string; senha: string } | { ok: false; email: string };

function lerEntrada(formData: FormData): Entrada {
  const emailBruto = formData.get("email");
  const senha = formData.get("senha");
  const email = typeof emailBruto === "string" ? emailBruto.trim().slice(0, MAX_EMAIL) : "";
  if (
    typeof emailBruto !== "string" ||
    typeof senha !== "string" ||
    email === "" ||
    emailBruto.trim().length > MAX_EMAIL ||
    !FORMATO_EMAIL.test(email) ||
    senha === "" ||
    senha.length > MAX_SENHA
  ) {
    return { ok: false, email };
  }
  return { ok: true, email, senha };
}

function erro(
  causa: "validacao" | "credenciais" | "indisponivel",
  email: string,
): EstadoEntrar {
  const mensagem =
    causa === "validacao"
      ? MSG_VALIDACAO
      : causa === "credenciais"
        ? MSG_CREDENCIAIS
        : MSG_INDISPONIVEL;
  return { tipo: "erro", causa, mensagem, email };
}

/**
 * Revokes a backend session without blocking on it (AC-9): a failure, an
 * exception or a slow backend never stops the caller.
 */
async function encerrarSemBloquear(painel: Painel, token: TokenSessao): Promise<void> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      painel.autenticacao.encerrar(token),
      new Promise<void>((resolve) => {
        temporizador = setTimeout(resolve, ESPERA_MAXIMA_LOGOUT_MS);
      }),
    ]);
  } catch {
    // By design (AC-9): revocation is best effort and the caller proceeds.
  } finally {
    if (temporizador !== undefined) clearTimeout(temporizador);
  }
}

export async function entrar(
  _anterior: EstadoEntrar,
  formData: FormData,
): Promise<EstadoEntrar> {
  const entrada = lerEntrada(formData);
  if (!entrada.ok) return erro("validacao", entrada.email);

  const jar = await cookies(); // dynamic data first (obterPainel contract)
  let painel: Painel;
  let segredo: Uint8Array;
  try {
    segredo = obterConfig().chaveSessao;
    painel = await obterPainel();
  } catch (causa) {
    // A configuration problem is shown by the page (AC-1); here it is just "unavailable".
    if (descreverErroDeConfiguracao(causa) === undefined) throw causa;
    return erro("indisponivel", entrada.email);
  }

  const resposta = await painel.autenticacao.entrar({
    email: entrada.email,
    senha: entrada.senha,
  });
  if (!resposta.ok) return estadoDeFalhaDeEntrada(resposta.falha, entrada.email);
  const sessao = resposta.valor;

  // MVP rule A2: only SERVIDOR_PUBLICO. Same text as a wrong password, no cookie.
  if (sessao.gestor.papel !== PAPEL_EXIGIDO) {
    await encerrarSemBloquear(painel, sessao.token);
    return erro("credenciais", entrada.email);
  }

  const maxAge = segundosAteExpirar(sessao.expiraEm, new Date());
  let valor: string | undefined;
  if (maxAge !== undefined) {
    try {
      valor = selar(
        {
          token: sessao.token,
          expiraEmSeg: Math.floor(Date.parse(sessao.expiraEm) / 1000),
          gestor: { nome: sessao.gestor.nome, papel: sessao.gestor.papel },
        },
        segredo,
      );
    } catch (causa) {
      if (!(causa instanceof SessaoGrandeDemaisError)) throw causa;
    }
  }
  if (maxAge === undefined || valor === undefined) {
    // Expired on arrival or too big for a cookie: do not leave a live backend session behind.
    await encerrarSemBloquear(painel, sessao.token);
    return erro("indisponivel", entrada.email);
  }

  // A new login replaces the cookie (no session fixation) and revokes the previous session.
  const anterior = abrir(jar.get(NOME_COOKIE)?.value, segredo);
  if (anterior.ok) await encerrarSemBloquear(painel, anterior.conteudo.token);

  jar.set(NOME_COOKIE, valor, opcoesDoCookie(maxAge));
  redirect("/demandas");
}

/** "Sair" (AC-9): revokes on the backend without blocking, always clears the cookie, goes to /entrar. */
export async function sair(): Promise<void> {
  const jar = await cookies();
  try {
    const segredo = obterConfig().chaveSessao;
    const aberto = abrir(jar.get(NOME_COOKIE)?.value, segredo);
    if (aberto.ok) {
      const painel = await obterPainel();
      await encerrarSemBloquear(painel, aberto.conteudo.token);
    }
  } catch (causa) {
    // An invalid environment must not trap the user in a session: only that is tolerated.
    if (descreverErroDeConfiguracao(causa) === undefined) throw causa;
  }
  jar.set(NOME_COOKIE, "", opcoesParaLimpar());
  redirect("/entrar");
}
