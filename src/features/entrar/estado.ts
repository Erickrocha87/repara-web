import type { PainelFailure } from "@/server/api/falhas";

/**
 * Sign-in outcomes shown on the Entrar screen (spec AC-19). A cause is a closed set carried
 * in the Server Action state, and the text is always app-owned pt-BR. Nothing from the backend
 * (error codes, messages, tokens) ever reaches the screen. (The Google sign-in and its causes
 * in the URL were removed with ADR-021.)
 */

export type CausaDaEntrada =
  | "limite"
  | "indisponivel"
  /** E-mail and password refused (password sign-in only; never read from the URL). */
  | "credenciais"
  /** Local field validation of the password form (no request was made). */
  | "validacao";

export type EstadoEntrar =
  | { tipo: "inicial" }
  | {
      tipo: "erro";
      causa: CausaDaEntrada;
      /** App-owned pt-BR text. */
      mensagem: string;
      /** Field to flag when `causa` is `validacao`. */
      campo?: "email" | "senha";
    };

export const ESTADO_ENTRAR_INICIAL: EstadoEntrar = { tipo: "inicial" };

export const MSG_INDISPONIVEL = "Não foi possível entrar agora. Tente em instantes.";

export const MSG_CREDENCIAIS = "E-mail ou senha incorretos.";
export const MSG_EMAIL_INVALIDO = "Informe um e-mail válido.";
export const MSG_SENHA_VAZIA = "Informe a senha.";
export const MSG_SENHA_LONGA = "A senha informada é longa demais.";

/** "Muitas tentativas. Tente de novo em N min." from `Retry-After` seconds. */
export function mensagemDeLimite(segundos: number | undefined): string {
  if (segundos === undefined || !Number.isFinite(segundos) || segundos <= 0) {
    return "Muitas tentativas. Tente de novo em alguns minutos.";
  }
  return `Muitas tentativas. Tente de novo em ${Math.max(1, Math.ceil(segundos / 60))} min.`;
}

export function mensagemDaCausa(causa: CausaDaEntrada, segundos?: number): string {
  switch (causa) {
    case "limite":
      return mensagemDeLimite(segundos);
    case "indisponivel":
      return MSG_INDISPONIVEL;
    case "credenciais":
      return MSG_CREDENCIAIS;
    case "validacao":
      return MSG_EMAIL_INVALIDO;
  }
}

export function estadoDeErro(causa: CausaDaEntrada, segundos?: number): EstadoEntrar {
  return { tipo: "erro", causa, mensagem: mensagemDaCausa(causa, segundos) };
}

/**
 * Password sign-in failure to state. `credenciaisInvalidas` is the one wrong-credentials
 * message; a limit shows the wait; everything else (service down, network, timeout,
 * unreadable answer, a refused body) is "unavailable".
 */
export function estadoDeFalhaDeSenha(falha: PainelFailure): EstadoEntrar {
  switch (falha.tipo) {
    case "credenciaisInvalidas":
      return estadoDeErro("credenciais");
    case "limiteExcedido":
      return estadoDeErro("limite", falha.segundos);
    default:
      return estadoDeErro("indisponivel");
  }
}

/** Field validation failure (no request is made). */
export function estadoDeValidacao(campo: "email" | "senha", mensagem: string): EstadoEntrar {
  return { tipo: "erro", causa: "validacao", mensagem, campo };
}
