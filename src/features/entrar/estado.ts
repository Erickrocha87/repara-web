import type { PainelFailure } from "@/server/api/falhas";

/**
 * Sign-in outcomes shown on the Entrar screen (spec AC-19). A cause is a closed
 * set: it travels in the URL (`/entrar?erro=...`) after the Google round trip and
 * in the Server Action state, and the text is always app-owned pt-BR. Nothing from
 * Google or from the backend (error codes, messages, tokens) ever reaches the
 * screen or the URL.
 */

export type CausaDaEntrada =
  | "naoAutorizado"
  | "tenteNovamente"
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

export const MSG_NAO_AUTORIZADO = "Sua conta Google não tem acesso ao painel. Peça a um administrador.";
export const MSG_TENTE_NOVAMENTE = "Não foi possível concluir a entrada. Tente novamente.";
export const MSG_INDISPONIVEL = "Não foi possível entrar agora. Tente em instantes.";

export const MSG_CREDENCIAIS = "E-mail ou senha incorretos.";
export const MSG_EMAIL_INVALIDO = "Informe um e-mail válido.";
export const MSG_SENHA_VAZIA = "Informe a senha.";
export const MSG_SENHA_LONGA = "A senha informada é longa demais.";

// Causes accepted from `?erro=`: the Google round trip only.
const CAUSAS: readonly CausaDaEntrada[] = ["naoAutorizado", "tenteNovamente", "limite", "indisponivel"];
const MAX_ESPERA_SEG = 3600;

/** "Muitas tentativas. Tente de novo em N min." from `Retry-After` seconds. */
export function mensagemDeLimite(segundos: number | undefined): string {
  if (segundos === undefined || !Number.isFinite(segundos) || segundos <= 0) {
    return "Muitas tentativas. Tente de novo em alguns minutos.";
  }
  return `Muitas tentativas. Tente de novo em ${Math.max(1, Math.ceil(segundos / 60))} min.`;
}

export function mensagemDaCausa(causa: CausaDaEntrada, segundos?: number): string {
  switch (causa) {
    case "naoAutorizado":
      return MSG_NAO_AUTORIZADO;
    case "tenteNovamente":
      return MSG_TENTE_NOVAMENTE;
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
 * Backend failure to cause (AC-19). An account outside the allowlist is the only
 * failure that says "no access"; a rejected token, nonce or body is "try again";
 * everything else that is not a limit is "unavailable".
 */
export function causaDeFalhaDeEntrada(falha: PainelFailure): {
  causa: CausaDaEntrada;
  segundos?: number;
} {
  switch (falha.tipo) {
    case "gestorNaoAutorizado":
      return { causa: "naoAutorizado" };
    case "tokenGoogleInvalido":
    case "naoAutenticado":
    case "acessoNegado":
    case "requisicaoInvalida":
      return { causa: "tenteNovamente" };
    case "limiteExcedido":
      return falha.segundos === undefined
        ? { causa: "limite" }
        : { causa: "limite", segundos: falha.segundos };
    default:
      return { causa: "indisponivel" };
  }
}

export function estadoDeFalhaDeEntrada(falha: PainelFailure): EstadoEntrar {
  const { causa, segundos } = causaDeFalhaDeEntrada(falha);
  return estadoDeErro(causa, segundos);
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

/** Destination of the redirect that carries a cause back to the screen. */
export function destinoDeErro(causa: CausaDaEntrada, segundos?: number): string {
  const params = new URLSearchParams({ erro: causa });
  if (causa === "limite" && segundos !== undefined && Number.isFinite(segundos) && segundos > 0) {
    params.set("espera", String(Math.min(Math.ceil(segundos), MAX_ESPERA_SEG)));
  }
  return `/entrar?${params.toString()}`;
}

/** Reads `erro` and `espera` from the URL; anything outside the closed set is ignored. */
export function erroDaUrl(
  erro: string | string[] | undefined,
  espera: string | string[] | undefined,
): EstadoEntrar | undefined {
  const bruto = Array.isArray(erro) ? erro[0] : erro;
  const causa = CAUSAS.find((c) => c === bruto);
  if (causa === undefined) return undefined;
  const textoEspera = Array.isArray(espera) ? espera[0] : espera;
  const segundos =
    causa === "limite" && textoEspera !== undefined && /^\d{1,4}$/.test(textoEspera)
      ? Math.min(Number(textoEspera), MAX_ESPERA_SEG)
      : undefined;
  return estadoDeErro(causa, segundos);
}
