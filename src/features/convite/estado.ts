/**
 * State and text of the staff link page `/convite` (spec 2026-12-04-acesso-por-convite, P3).
 * Kept outside the `"use server"` file. Every message is app-owned pt-BR text: never the server's
 * `message`, the token, the password or an e-mail beyond the masked one the backend returns.
 */

import type { PainelFailure } from "@/server/api/falhas";
import type { ConsultaConvite } from "@/server/painel/dominio";

/** 8 to 72 bytes in UTF-8, the backend's rule (bcrypt reads at most 72). Owner, 2026-12-05 (was 12). */
export const SENHA_MIN_BYTES = 8;
export const SENHA_MAX_BYTES = 72;

export type EstadoConsulta =
  | { tipo: "valido"; convite: ConsultaConvite }
  | { tipo: "invalido"; mensagem: string }
  | { tipo: "erro"; mensagem: string };

export type CampoAceite = "senha" | "confirmacao";

export type EstadoAceite =
  | { tipo: "inicial" }
  | { tipo: "erro"; mensagem: string; campo?: CampoAceite; invalido?: true };

export const ESTADO_ACEITE_INICIAL: EstadoAceite = { tipo: "inicial" };

export const MSG_LINK_INVALIDO =
  "Ele venceu, já foi usado ou foi trocado por um novo. Peça ao administrador do painel para reenviar o convite: o novo chega no seu e-mail.";
export const MSG_SENHA_CURTA = `A senha precisa ter pelo menos ${SENHA_MIN_BYTES} caracteres.`;
export const MSG_SENHA_LONGA = "A senha é longa demais. Use até 72 caracteres sem acento.";
export const MSG_CONFIRMACAO = "As duas senhas não são iguais.";
export const MSG_INDISPONIVEL =
  "O cadastro de senha não está disponível agora. Tente mais tarde ou fale com o administrador.";

/** Size of a text in UTF-8 bytes (an accented letter takes two). */
export function bytesUtf8(texto: string): number {
  return new TextEncoder().encode(texto).length;
}

/** Message for the new password, or `undefined` when it is acceptable. */
export function erroDeSenha(senha: string): string | undefined {
  const bytes = bytesUtf8(senha);
  if (bytes < SENHA_MIN_BYTES) return MSG_SENHA_CURTA;
  if (bytes > SENHA_MAX_BYTES) return MSG_SENHA_LONGA;
  return undefined;
}

/** A failure of the backend as page text. `conviteInvalido` ends the page (no form any more). */
export function mensagemDaFalhaDoConvite(falha: PainelFailure): {
  mensagem: string;
  invalido: boolean;
} {
  switch (falha.tipo) {
    case "conviteInvalido":
      return { mensagem: MSG_LINK_INVALIDO, invalido: true };
    case "servicoIndisponivel":
      return { mensagem: MSG_INDISPONIVEL, invalido: false };
    case "limiteExcedido":
      return {
        mensagem:
          falha.segundos === undefined
            ? "Muitas tentativas. Aguarde alguns minutos e tente de novo."
            : `Muitas tentativas. Aguarde ${falha.segundos} s e tente de novo.`,
        invalido: false,
      };
    case "requisicaoInvalida":
      return { mensagem: MSG_SENHA_CURTA, invalido: false };
    default:
      return {
        mensagem: "Não foi possível concluir agora. Tente de novo em instantes.",
        invalido: false,
      };
  }
}

export const ROTULO_DO_PAPEL_CONVITE: Readonly<Record<ConsultaConvite["papel"], string>> = {
  SERVIDOR_PUBLICO: "servidor público",
  ADMINISTRADOR: "administrador",
};
