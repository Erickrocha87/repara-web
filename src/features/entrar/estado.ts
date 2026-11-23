import type { PainelFailure } from "@/server/api/falhas";

/**
 * State returned by the `entrar` Server Action for `useActionState` (T6). Kept
 * outside the `"use server"` file, which may only export async functions.
 * Field names of the form: `email` and `senha`.
 */

export type CausaDoErroDeEntrada = "validacao" | "credenciais" | "limite" | "indisponivel";

export type EstadoEntrar =
  | { tipo: "inicial" }
  | {
      tipo: "erro";
      causa: CausaDoErroDeEntrada;
      /** App-owned pt-BR text (AC-11). */
      mensagem: string;
      /** Kept so the form can refill it; the password is never returned. */
      email: string;
    };

export const ESTADO_ENTRAR_INICIAL: EstadoEntrar = { tipo: "inicial" };

export const MSG_VALIDACAO = "Informe um e-mail e uma senha válidos.";
export const MSG_CREDENCIAIS = "E-mail ou senha incorretos.";
export const MSG_INDISPONIVEL = "Não foi possível entrar agora. Tente em instantes.";

/** "Muitas tentativas. Tente de novo em N min." from `Retry-After` seconds (AC-11). */
export function mensagemDeLimite(segundos: number | undefined): string {
  if (segundos === undefined || !Number.isFinite(segundos) || segundos <= 0) {
    return "Muitas tentativas. Tente de novo em alguns minutos.";
  }
  return `Muitas tentativas. Tente de novo em ${Math.max(1, Math.ceil(segundos / 60))} min.`;
}

/**
 * Login failure to screen state. Unknown e-mail, wrong password, a rejected
 * body and an account that is not allowed all give the SAME text, so the screen
 * never reveals whether an e-mail exists (AC-11).
 */
export function estadoDeFalhaDeEntrada(falha: PainelFailure, email: string): EstadoEntrar {
  switch (falha.tipo) {
    case "credenciaisInvalidas":
    case "naoAutenticado":
    case "acessoNegado":
    case "requisicaoInvalida":
      return { tipo: "erro", causa: "credenciais", mensagem: MSG_CREDENCIAIS, email };
    case "limiteExcedido":
      return {
        tipo: "erro",
        causa: "limite",
        mensagem: mensagemDeLimite(falha.segundos),
        email,
      };
    default:
      return { tipo: "erro", causa: "indisponivel", mensagem: MSG_INDISPONIVEL, email };
  }
}
