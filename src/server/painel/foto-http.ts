import "server-only";

import type { EventoDeLog } from "@/server/api/client";
import { lerEnvelope, lerRetryAfter, mapearErro, type EnvelopeDeErro } from "@/server/api/erros";
import { falhou, ok, type PainelFailure, type Resultado } from "@/server/api/falhas";

import type { FotoBytes, TokenSessao } from "./dominio";
import type { PainelRepositorio } from "./portas";
import { bytesCombinamComTipo, lerTipoDeFoto, MAX_BYTES_FOTO } from "./regras-foto";

/**
 * HTTP adapter of `PainelRepositorio.foto` (task WD2; panel API contract,
 * `GET /gestor/imagens/{id}`; README requirements 1 to 8). It has its own `fetch`
 * because the shared client only reads JSON up to 1 MiB.
 *
 * Bearer of the caller's session, fixed origin and route, `redirect: "error"`, no
 * caching, one timeout for headers and body, and a byte cap enforced while the body
 * streams. The whole photo is buffered before it is returned (the backend holds one of
 * its global slots until the response is written). Nothing from the browser request
 * reaches this module, so nothing can be forwarded; the client IP is not sent (this
 * limit is per session). No automatic retry: the photo grid retries later.
 * `RT`: not run against the real backend.
 */

export type FotosDoPainel = Pick<PainelRepositorio, "foto">;

export type OpcoesFotoHttp = {
  /** Validated base URL (see `config.ts`). */
  baseUrl: string;
  fetch: typeof fetch;
  /** Receives method, route template, status, internalCode and duration only. */
  registrar?: (evento: EventoDeLog) => void;
  /** Monotonic clock in ms, injectable for tests. */
  agora?: () => number;
};

/**
 * Longest wait for the whole photo. The backend may wait up to 2 s for a slot and then
 * up to 30 s (its default) for the storage; the rest is the transfer margin.
 */
export const TIMEOUT_FOTO_MS = 35_000;

/** Largest error envelope read; a bigger one is ignored and the status decides. */
export const LIMITE_CORPO_ERRO_FOTO_BYTES = 16 * 1024;

const ROTA_IMAGENS = "/gestor/imagens";
const ROTA_IMAGEM_LOG = "/gestor/imagens/:id";

/** The backend's path id (API contract, "Path ids"). Narrower than the proxy's `ID_FOTO`. */
const ID_IMAGEM = /^[1-9][0-9]{0,18}$/;

/** Releases the connection of a body that will not be read. */
async function descartar(resposta: Response): Promise<void> {
  await resposta.body?.cancel().catch(() => undefined);
}

/** The whole body, or `null` as soon as it passes `limite` bytes (the rest is cancelled). */
async function lerBytesLimitados(
  resposta: Response,
  limite: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  if (resposta.body === null) return new Uint8Array(0);
  const leitor = resposta.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > limite) {
      await leitor.cancel().catch(() => undefined);
      return null;
    }
    partes.push(value);
  }
  const bytes = new Uint8Array(total);
  let posicao = 0;
  for (const parte of partes) {
    bytes.set(parte, posicao);
    posicao += parte.byteLength;
  }
  return bytes;
}

async function lerEnvelopeDeFalha(resposta: Response): Promise<EnvelopeDeErro | null> {
  try {
    const bytes = await lerBytesLimitados(resposta, LIMITE_CORPO_ERRO_FOTO_BYTES);
    if (bytes === null) return null;
    return lerEnvelope(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    // Unreadable or not JSON: the status alone decides.
    return null;
  }
}

function falhaDoStatus(
  status: number,
  envelope: EnvelopeDeErro | null,
  retryAfter: string | null,
): PainelFailure {
  // `503` carries the wait the backend asks for when no photo slot is free.
  if (status === 503) {
    const segundos = lerRetryAfter(retryAfter);
    return segundos === undefined
      ? { tipo: "servicoIndisponivel" }
      : { tipo: "servicoIndisponivel", segundos };
  }
  // Only `200` carries a photo; any other success (`204`, `206`) is not a valid answer.
  if (status >= 200 && status <= 299) return { tipo: "respostaInvalida" };
  return mapearErro(status, envelope, retryAfter);
}

/**
 * GET of one photo of the backend (`caminho`, an already validated path) with the caller's bearer:
 * fixed origin, `redirect: "error"`, no cache, one timeout, a byte cap while streaming, and the
 * bytes checked against the declared type. Shared by the occurrence photos and the profile photo.
 */
export async function baixarFoto(
  opcoes: OpcoesFotoHttp,
  token: TokenSessao,
  caminho: string,
  rotaLog: string,
): Promise<Resultado<FotoBytes>> {
  const agora = opcoes.agora ?? (() => Date.now());
  const inicio = agora();
  const registrar = (parcial: Pick<EventoDeLog, "status" | "internalCode">): void => {
    try {
      opcoes.registrar?.({
        metodo: "GET",
        rota: rotaLog,
        duracaoMs: agora() - inicio,
        ...parcial,
      });
    } catch {
      // Logging must never break the adapter, which never throws.
    }
  };
  const terminar = (
    falha: PainelFailure,
    parcial: Pick<EventoDeLog, "status" | "internalCode"> = {},
  ): Resultado<never> => {
    registrar(parcial);
    return falhou(falha);
  };

  let status: number | undefined;
  try {
    const base = opcoes.baseUrl.replace(/\/+$/, "");
    const resposta = await opcoes.fetch(`${base}${caminho}`, {
      method: "GET",
      headers: { Accept: "image/jpeg, image/png", Authorization: `Bearer ${token}` },
      cache: "no-store",
      // A redirect would forward the bearer token to another host.
      redirect: "error",
      // Also aborts a body that stalls while it is being read.
      signal: AbortSignal.timeout(TIMEOUT_FOTO_MS),
    });
    status = resposta.status;

    if (status !== 200) {
      const envelope = await lerEnvelopeDeFalha(resposta);
      return terminar(falhaDoStatus(status, envelope, resposta.headers.get("Retry-After")), {
        status,
        ...(envelope?.internalCode === undefined
          ? {}
          : { internalCode: envelope.internalCode }),
      });
    }

    const tipo = lerTipoDeFoto(
      (resposta.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase(),
    );
    // The declared length only refuses early; the cap on the stream is what counts.
    const declarado = Number(resposta.headers.get("Content-Length") ?? "0");
    if (tipo === undefined || declarado > MAX_BYTES_FOTO) {
      await descartar(resposta);
      return terminar({ tipo: "respostaInvalida" }, { status });
    }

    const bytes = await lerBytesLimitados(resposta, MAX_BYTES_FOTO);
    if (bytes === null) return terminar({ tipo: "respostaInvalida" }, { status });
    const foto: FotoBytes = { bytes, contentType: tipo };
    if (!bytesCombinamComTipo(foto)) return terminar({ tipo: "respostaInvalida" }, { status });
    registrar({ status });
    return ok(foto);
  } catch (erro) {
    // The error is dropped: it may carry the URL.
    const esgotado = erro instanceof DOMException && erro.name === "TimeoutError";
    return terminar(
      { tipo: esgotado ? "tempoEsgotado" : "semConexao" },
      status === undefined ? {} : { status },
    );
  }
}

export function criarFotoHttp(opcoes: OpcoesFotoHttp, token: TokenSessao): FotosDoPainel {
  return {
    async foto(imagemId): Promise<Resultado<FotoBytes>> {
      // Refused without a request: only the backend's own id shape builds a path.
      if (!ID_IMAGEM.test(imagemId)) return falhou({ tipo: "requisicaoInvalida", campos: ["id"] });
      return baixarFoto(opcoes, token, `${ROTA_IMAGENS}/${encodeURIComponent(imagemId)}`, ROTA_IMAGEM_LOG);
    },
  };
}
