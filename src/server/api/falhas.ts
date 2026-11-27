/**
 * Typed failures of the panel's backend calls (spec "Mapeamento de erros").
 *
 * A failure carries only app-owned data: its kind, an optional status, a
 * sanitized `internalCode`, field names and a wait time. It never carries the
 * server `message`/`description`, a URL, a body, a token or a rejected value
 * (AC-5, AC-6). User-facing text comes from `mensagemDaFalha`.
 */

/** Why a mutation was refused with a conflict, when the backend says so. */
export type CausaConflito =
  /** `409 CONFLITO` naming `numeroProtocolo`: another demanda holds that protocol. */
  | "protocoloEmUso"
  /** `409 PROTOCOLO_DEFINIDO`: the demanda already has a different protocol. */
  | "protocoloDefinido"
  /** `409 DEMANDA_ENCERRADA`. */
  | "demandaEncerrada"
  /** `409 OCORRENCIA_UNICA`: split of the only occurrence. */
  | "ocorrenciaUnica";

export type PainelFailure =
  | { tipo: "naoAutenticado" }
  /** `401 TOKEN_GOOGLE_INVALIDO`: Google ID token or nonce rejected (any reason). */
  | { tipo: "tokenGoogleInvalido" }
  /** `403 GESTOR_NAO_AUTORIZADO`: valid Google account that is not on the allowlist. */
  | { tipo: "gestorNaoAutorizado" }
  | { tipo: "acessoNegado" }
  | { tipo: "naoEncontrado" }
  /** `causa` is absent for a plain conflict (stale data, already decided, ...). */
  | { tipo: "conflito"; causa?: CausaConflito }
  | {
      tipo: "requisicaoInvalida";
      campos: readonly string[];
      /** `422 TRANSICAO_INVALIDA`: status change not allowed. */
      causa?: "transicaoInvalida";
    }
  | { tipo: "limiteExcedido"; segundos?: number }
  /** `segundos`: wait asked by `Retry-After`, kept only where an adapter reads it (photos). */
  | { tipo: "servicoIndisponivel"; segundos?: number }
  | { tipo: "servidor" }
  | { tipo: "semConexao" }
  | { tipo: "tempoEsgotado" }
  | { tipo: "respostaInvalida" }
  /** Status or code outside the table. */
  | { tipo: "desconhecida"; status?: number };

export type FalhaTipo = PainelFailure["tipo"];

export type Resultado<T> =
  | { ok: true; valor: T }
  | { ok: false; falha: PainelFailure };

export function ok<T>(valor: T): Resultado<T> {
  return { ok: true, valor };
}

export function falhou<T = never>(falha: PainelFailure): Resultado<T> {
  return { ok: false, falha };
}

/** App-owned pt-BR text for a failure. Context-specific copy (AC-8, AC-11, AC-21, AC-27) is chosen by the caller. */
export function mensagemDaFalha(falha: PainelFailure): string {
  switch (falha.tipo) {
    case "naoAutenticado":
      return "Sua sessão expirou. Entre novamente.";
    case "tokenGoogleInvalido":
      return "Não foi possível concluir a entrada. Tente novamente.";
    case "gestorNaoAutorizado":
      return "Sua conta Google não tem acesso ao painel. Peça a um administrador.";
    case "acessoNegado":
      return "Você não tem permissão para esta ação.";
    case "naoEncontrado":
      return "Não encontramos o que você procurou.";
    case "conflito":
      return "Outra pessoa alterou este item. Atualize a página e tente de novo.";
    case "requisicaoInvalida":
      return "Algum dado não foi aceito. Revise e tente novamente.";
    case "limiteExcedido":
      return falha.segundos === undefined
        ? "Muitas tentativas. Aguarde um instante."
        : `Muitas tentativas. Aguarde ${falha.segundos} s.`;
    case "servicoIndisponivel":
      return "Serviço indisponível. Tente em instantes.";
    case "servidor":
      return "Erro no servidor. Tente novamente.";
    case "semConexao":
      return "Sem conexão com o servidor. Tente novamente.";
    case "tempoEsgotado":
      return "O servidor demorou para responder. Tente novamente.";
    case "respostaInvalida":
      return "O servidor enviou uma resposta inesperada. Tente novamente.";
    case "desconhecida":
      return "Não foi possível concluir a ação. Tente novamente.";
  }
}
