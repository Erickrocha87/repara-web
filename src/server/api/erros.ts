import { type PainelFailure } from "./falhas";

/**
 * Reads the backend error envelope (`StandardError`) and maps it to a
 * `PainelFailure`. Source: `../repara/docs/API_CONTRACT.md`, "Error envelope"
 * and "internalCode catalogue". Only the `internalCode` and the names of the
 * rejected fields are read; `message`, `description` and the validator texts
 * are never kept.
 */

export type EnvelopeDeErro = {
  /** Sanitized `internalCode`, when present and well formed. */
  internalCode?: string;
  /** Names of rejected fields (`response[].campo`), sanitized. */
  campos: string[];
};

const CODIGO_VALIDO = /^[A-Z][A-Z0-9_]{0,63}$/;
const CAMPO_VALIDO = /^[A-Za-z0-9_.\-[\]]{1,64}$/;
const MAX_CAMPOS = 20;

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

/** Returns `null` when the body is not an error envelope. Never throws. */
export function lerEnvelope(corpo: unknown): EnvelopeDeErro | null {
  if (!ehObjeto(corpo)) return null;
  const codigo = corpo.internalCode;
  const internalCode =
    typeof codigo === "string" && CODIGO_VALIDO.test(codigo)
      ? codigo
      : undefined;

  const campos: string[] = [];
  const resposta = corpo.response;
  if (Array.isArray(resposta)) {
    for (const item of resposta) {
      if (campos.length >= MAX_CAMPOS) break;
      if (ehObjeto(item) && typeof item.campo === "string") {
        if (CAMPO_VALIDO.test(item.campo)) campos.push(item.campo);
      }
    }
  }
  if (internalCode === undefined && campos.length === 0) return null;
  return internalCode === undefined ? { campos } : { internalCode, campos };
}

/** `Retry-After` in integer seconds, clamped to 1..3600. Dates and garbage give `undefined`. */
export function lerRetryAfter(valor: string | null): number | undefined {
  if (valor === null) return undefined;
  const texto = valor.trim();
  if (!/^\d{1,6}$/.test(texto)) return undefined;
  return Math.min(Math.max(Number(texto), 1), 3600);
}

function pelaStatus(
  status: number,
  campos: readonly string[],
  segundos: number | undefined,
): PainelFailure {
  if (status === 400 || status === 413 || status === 415 || status === 422) {
    return { tipo: "requisicaoInvalida", campos };
  }
  if (status === 401) return { tipo: "naoAutenticado" };
  if (status === 403) return { tipo: "acessoNegado" };
  if (status === 404) return { tipo: "naoEncontrado" };
  if (status === 409) return { tipo: "conflito" };
  if (status === 410) return { tipo: "conviteInvalido" };
  if (status === 429) {
    return segundos === undefined
      ? { tipo: "limiteExcedido" }
      : { tipo: "limiteExcedido", segundos };
  }
  if (status >= 500 && status <= 599) return { tipo: "servidor" };
  return { tipo: "desconhecida", status };
}

/**
 * Table "Mapeamento de erros" of the spec. An unknown code or a missing
 * envelope falls back to the HTTP status.
 */
export function mapearErro(
  status: number,
  envelope: EnvelopeDeErro | null,
  retryAfter: string | null = null,
): PainelFailure {
  const campos = envelope?.campos ?? [];
  const segundos = lerRetryAfter(retryAfter);
  switch (envelope?.internalCode) {
    case "NAO_AUTENTICADO":
      return { tipo: "naoAutenticado" };
    case "ACESSO_NEGADO":
      return { tipo: "acessoNegado" };
    case "CREDENCIAIS_INVALIDAS":
      return { tipo: "credenciaisInvalidas" };
    case "CONVITE_INVALIDO":
      return { tipo: "conviteInvalido" };
    case "TOKEN_GOOGLE_INVALIDO":
      return { tipo: "tokenGoogleInvalido" };
    case "GESTOR_NAO_AUTORIZADO":
      return { tipo: "gestorNaoAutorizado" };
    case "RECURSO_NAO_ENCONTRADO":
      return { tipo: "naoEncontrado" };
    case "CONFLITO":
      // The only `CONFLITO` with fields in the contract is the duplicate protocol.
      return campos.includes("numeroProtocolo")
        ? { tipo: "conflito", causa: "protocoloEmUso" }
        : { tipo: "conflito" };
    case "PROTOCOLO_DEFINIDO":
      return { tipo: "conflito", causa: "protocoloDefinido" };
    case "DEMANDA_ENCERRADA":
      return { tipo: "conflito", causa: "demandaEncerrada" };
    case "OCORRENCIA_UNICA":
      return { tipo: "conflito", causa: "ocorrenciaUnica" };
    case "TRANSICAO_INVALIDA":
      return {
        tipo: "requisicaoInvalida",
        campos: [],
        causa: "transicaoInvalida",
      };
    case "VALIDACAO_FALHOU":
    case "CORPO_ILEGIVEL":
    case "PARAMETRO_AUSENTE":
    case "PARAMETRO_INVALIDO":
    case "REQUISICAO_INVALIDA":
    case "TIPO_MIDIA_NAO_ACEITO":
    case "TIPO_MIDIA_NAO_SUPORTADO":
    case "CORPO_MUITO_GRANDE":
      return { tipo: "requisicaoInvalida", campos };
    case "LIMITE_EXCEDIDO":
      return segundos === undefined
        ? { tipo: "limiteExcedido" }
        : { tipo: "limiteExcedido", segundos };
    case "SERVICO_INDISPONIVEL":
    case "LOGIN_GOOGLE_INDISPONIVEL":
    case "LOGIN_SENHA_INDISPONIVEL":
      return { tipo: "servicoIndisponivel" };
    case "ERRO_INTERNO":
      return { tipo: "servidor" };
    default:
      return pelaStatus(status, campos, segundos);
  }
}
