"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { ipDoCliente } from "@/server/api/ip-cliente";
import { obterConfig, type PainelConfig } from "@/server/config";
import { descreverErroDeConfiguracao } from "@/server/painel/erro-configuracao";
import type { Painel } from "@/server/painel/portas";
import { obterPainel } from "@/server/painel/repositorio";
import { NOME_COOKIE, opcoesDoCookie } from "@/server/session/cookie";
import { prepararSessao } from "@/server/session/preparar-sessao";

import {
  erroDeSenha,
  mensagemDaFalhaDoConvite,
  MSG_CONFIRMACAO,
  MSG_INDISPONIVEL,
  MSG_LINK_INVALIDO,
  type EstadoAceite,
  type EstadoConsulta,
} from "./estado";

/**
 * Server Actions of the staff link page `/convite` (spec 2026-12-04-acesso-por-convite, P3). The
 * page reads the token from the URL fragment (never sent by the browser) and hands it to these
 * actions in the POST body only. Nothing here logs, and no message carries the token, the
 * password, server text or an e-mail. A malformed token is refused without a request. On success
 * the session cookie is set exactly as on a sign-in, and the browser goes to `/demandas`.
 */

const TOKEN = /^[A-Za-z0-9_-]{43}$/;

type Contexto = { config: PainelConfig; painel: Painel };

async function carregar(): Promise<Contexto | undefined> {
  try {
    return { config: obterConfig(), painel: await obterPainel() };
  } catch (causa) {
    if (descreverErroDeConfiguracao(causa) === undefined) throw causa;
    return undefined;
  }
}

function lerToken(valor: unknown): string | undefined {
  return typeof valor === "string" && TOKEN.test(valor) ? valor : undefined;
}

/** What the link shows (kind, role, masked e-mail), or why it cannot be used. */
export async function consultarConvite(tokenBruto: unknown): Promise<EstadoConsulta> {
  const token = lerToken(tokenBruto);
  if (token === undefined) return { tipo: "invalido", mensagem: MSG_LINK_INVALIDO };
  const cabecalhos = await headers(); // dynamic data first (obterPainel contract)
  const contexto = await carregar();
  if (contexto === undefined) return { tipo: "erro", mensagem: MSG_INDISPONIVEL };
  const { config, painel } = contexto;

  const resposta = await painel.autenticacao.consultarConvite(
    { token },
    ipDoCliente(cabecalhos, config.ipCliente),
  );
  if (resposta.ok) return { tipo: "valido", convite: resposta.valor };
  const { mensagem, invalido } = mensagemDaFalhaDoConvite(resposta.falha);
  return invalido ? { tipo: "invalido", mensagem } : { tipo: "erro", mensagem };
}

/** Creates the password and signs in. Returns only on failure. */
export async function aceitarConvite(
  _anterior: EstadoAceite,
  formulario: FormData,
): Promise<EstadoAceite> {
  const jar = await cookies(); // dynamic data first (obterPainel contract)
  const cabecalhos = await headers();
  const token = lerToken(formulario.get("token"));
  if (token === undefined) return { tipo: "erro", mensagem: MSG_LINK_INVALIDO, invalido: true };
  const senha = formulario.get("senha");
  const confirmacao = formulario.get("confirmacao");
  if (typeof senha !== "string") return { tipo: "erro", mensagem: MSG_CONFIRMACAO, campo: "senha" };
  const erro = erroDeSenha(senha);
  if (erro !== undefined) return { tipo: "erro", mensagem: erro, campo: "senha" };
  if (confirmacao !== senha) return { tipo: "erro", mensagem: MSG_CONFIRMACAO, campo: "confirmacao" };

  const contexto = await carregar();
  if (contexto === undefined) return { tipo: "erro", mensagem: MSG_INDISPONIVEL };
  const { config, painel } = contexto;

  const resposta = await painel.autenticacao.aceitarConvite(
    { token, senha },
    ipDoCliente(cabecalhos, config.ipCliente),
  );
  if (!resposta.ok) {
    const { mensagem, invalido } = mensagemDaFalhaDoConvite(resposta.falha);
    return invalido ? { tipo: "erro", mensagem, invalido: true } : { tipo: "erro", mensagem };
  }
  const preparada = await prepararSessao({
    painel,
    segredo: config.chaveSessao,
    sessao: resposta.valor,
    cookieAtual: jar.get(NOME_COOKIE)?.value,
  });
  // The password is set even if the session cannot be kept here: the person signs in normally.
  if (!preparada.ok) redirect("/entrar");
  jar.set(NOME_COOKIE, preparada.valor, opcoesDoCookie(preparada.maxAge));
  redirect("/demandas");
}
