/**
 * State and shared text of the staff administration page (spec AC-21, PW5). Kept outside the
 * `"use server"` file, which may only export async functions. Every message is app-owned pt-BR
 * text: never the server's `message`, a URL, a token or an e-mail the server echoed.
 */

import type { PapelAutorizavel } from "@/server/painel/dominio";

export const ROTULO_DO_PAPEL: Readonly<Record<PapelAutorizavel, string>> = {
  SERVIDOR_PUBLICO: "Servidor público",
  ADMINISTRADOR: "Administrador",
};

export type CampoAutorizacao = "email" | "papel";

export type EstadoAutorizacao =
  | { tipo: "inicial" }
  | { tipo: "sucesso"; mensagem: string }
  | {
      tipo: "erro";
      /**
       * `campo`: shown on the field (focus goes to it); `conflito`: the e-mail is already
       * authorized; `geral`: any other failure.
       */
      causa: "campo" | "conflito" | "geral";
      mensagem: string;
      campos: Readonly<Partial<Record<CampoAutorizacao, string>>>;
    };

export type EstadoDesativacao =
  | { tipo: "inicial" }
  | { tipo: "sucesso"; mensagem: string }
  | {
      tipo: "erro";
      /** `conflito`: own row or last administrator; `naoEncontrado`: gone meanwhile. */
      causa: "conflito" | "naoEncontrado" | "geral";
      mensagem: string;
    };

export const ESTADO_AUTORIZACAO_INICIAL: EstadoAutorizacao = { tipo: "inicial" };
export const ESTADO_DESATIVACAO_INICIAL: EstadoDesativacao = { tipo: "inicial" };

export const MAX_EMAIL = 160;

export const MSG_REVISE = "Revise os campos indicados.";
export const MSG_EMAIL_VAZIO = "Informe o e-mail.";
export const MSG_EMAIL_INVALIDO =
  "Use um e-mail só com letras sem acento, números e os símbolos . _ % + - (até 160 caracteres).";
export const MSG_PAPEL_INVALIDO = "Escolha o papel.";
export const MSG_JA_AUTORIZADO = "Este e-mail já está autorizado.";
export const MSG_AUTORIZADO =
  "Servidor autorizado. Peça que entre com a conta Google desse e-mail.";
export const MSG_REATIVADO =
  "Servidor reativado. As sessões anteriores foram encerradas e ele precisa entrar de novo com o Google.";
export const MSG_DESATIVADO = "Servidor desativado. As sessões dele foram encerradas.";
export const MSG_NAO_PODE_DESATIVAR =
  "Não é possível desativar a sua própria conta nem o último administrador.";
export const MSG_NAO_ENCONTRADO = "Este servidor não existe mais. A lista foi atualizada.";
