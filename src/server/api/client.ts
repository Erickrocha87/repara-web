import "server-only";

import { lerEnvelope, mapearErro } from "./erros";
import { falhou, ok, type PainelFailure, type Resultado } from "./falhas";
import { lerIpUnico } from "./ip-cliente";

/**
 * Server-side HTTP client for the Repara backend (spec ADR-W1, AC-5).
 * `fetch` is injected so tests never touch the network. Mutations are never
 * retried here. Only routes documented in the backend contract may be passed
 * in `caminho`; this module does not know any route.
 */

export const TIMEOUT_LEITURA_MS = 15_000;
export const TIMEOUT_MUTACAO_MS = 30_000;
/** Largest response body read (1 MiB); above it the response is invalid. */
export const LIMITE_CORPO_BYTES = 1_048_576;
/** Highest cap a request may ask for (16 MiB). */
export const LIMITE_CORPO_MAXIMO_BYTES = 16 * 1_048_576;
export const ROTA_NAO_REGISTRADA = "(sem rota registrada)";

export type Metodo = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type EventoDeLog = {
  metodo: Metodo;
  /** Route template from `rotaLog` (never a raw path with ids or codes). */
  rota: string;
  status?: number;
  internalCode?: string;
  duracaoMs: number;
};

export type OpcoesDoCliente = {
  /** Validated base URL (see `config.ts`), without trailing slash. */
  baseUrl: string;
  fetch: typeof fetch;
  /** Receives route, status, internalCode and duration only (spec "Logs"). */
  registrar?: (evento: EventoDeLog) => void;
  /** Monotonic clock in ms, injectable for tests. */
  agora?: () => number;
  /** `PAINEL_CHAVE_IP`: server only, never logged. Without it no IP is sent. */
  chavePainel?: string;
  /**
   * Client IP of the request being served, for `/gestor/**` calls that do not pass `ipCliente`
   * (reads, mutations, administration, logout). Called only when `chavePainel` is set; an
   * exception counts as "no IP". Injected so this module never reads request headers itself.
   */
  ipDaRequisicao?: () => Promise<string | undefined>;
};

export const CABECALHO_IP_CLIENTE = "X-Repara-Cliente-Ip";
export const CABECALHO_CHAVE_PAINEL = "X-Repara-Painel-Chave";
const PREFIXO_GESTOR = "/gestor/";

export type ValorDeConsulta = string | number | boolean;

type Base = {
  metodo: Metodo;
  /**
   * Absolute path starting with a single `/`, only `[A-Za-z0-9/_\-.]`, no `.`
   * or `..` segments. Callers must pass already validated ids.
   */
  caminho: string;
  /** Route template for logs, e.g. `/demandas/:id`. Never put ids in it. */
  rotaLog?: string;
  consulta?: Readonly<Record<string, ValorDeConsulta | readonly ValorDeConsulta[] | undefined>>;
  /** JSON body. */
  corpo?: unknown;
  /** `multipart/form-data` body (a file upload); never together with `corpo`. */
  formulario?: FormData;
  /** Backend bearer token, sent only from the server. */
  token?: string;
  /**
   * Client IP from `ipDoCliente` (spec AC-12). Forwarded, together with the
   * panel key, only on `/gestor/**` routes and only when the client has a key.
   * Absent: the client's `ipDaRequisicao` is asked instead.
   */
  ipCliente?: string;
  /**
   * Response body cap of this request, for the few routes whose legitimate answer
   * can exceed `LIMITE_CORPO_BYTES` (the default). Honoured only as an integer from 1
   * to `LIMITE_CORPO_MAXIMO_BYTES`; any other value means the default.
   */
  limiteCorpoBytes?: number;
};

export type RequisicaoSemLeitura = Base & { ler?: undefined };
export type RequisicaoComLeitura<T> = Base & {
  /**
   * Validates the success JSON. Return `undefined` (or throw) when invalid. `status` is the
   * 2xx status actually received, for routes whose meaning depends on it (`201` vs `200`).
   */
  ler: (json: unknown, status: number) => T | undefined;
};

export type ClienteBackend = {
  requisitar(requisicao: RequisicaoSemLeitura): Promise<Resultado<undefined>>;
  requisitar<T>(requisicao: RequisicaoComLeitura<T>): Promise<Resultado<T>>;
};

const CARACTERES_DO_CAMINHO = /^\/[A-Za-z0-9/_\-.]*$/;

function caminhoSeguro(caminho: string): boolean {
  if (caminho.startsWith("//") || !CARACTERES_DO_CAMINHO.test(caminho)) {
    return false;
  }
  return !caminho.split("/").some((s) => s === "." || s === "..");
}

/** Reads the body as text; `null` when it exceeds `limite` bytes. */
async function lerCorpoLimitado(resposta: Response, limite: number): Promise<string | null> {
  if (resposta.body === null) return "";
  const leitor = resposta.body.getReader();
  const decodificador = new TextDecoder();
  let total = 0;
  let texto = "";
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > limite) {
      await leitor.cancel().catch(() => undefined);
      return null;
    }
    texto += decodificador.decode(value, { stream: true });
  }
  return texto + decodificador.decode();
}

function limiteDoCorpo(pedido: number | undefined): number {
  return pedido !== undefined &&
    Number.isSafeInteger(pedido) &&
    pedido >= 1 &&
    pedido <= LIMITE_CORPO_MAXIMO_BYTES
    ? pedido
    : LIMITE_CORPO_BYTES;
}

function montarUrl(
  baseUrl: string,
  caminho: string,
  consulta: Base["consulta"],
): string {
  const params = new URLSearchParams();
  for (const [chave, valor] of Object.entries(consulta ?? {})) {
    if (valor === undefined) continue;
    const valores = Array.isArray(valor) ? valor : [valor];
    for (const item of valores) params.append(chave, String(item));
  }
  const texto = params.toString();
  return `${baseUrl.replace(/\/+$/, "")}${caminho}${texto === "" ? "" : `?${texto}`}`;
}

async function ipDoProvedor(
  provedor: OpcoesDoCliente["ipDaRequisicao"],
): Promise<string | undefined> {
  if (provedor === undefined) return undefined;
  try {
    return lerIpUnico(await provedor());
  } catch {
    // Outside a request scope (e.g. a retry in `after()`): no IP, the key still goes.
    return undefined;
  }
}

function ehTimeout(erro: unknown): boolean {
  return erro instanceof DOMException && erro.name === "TimeoutError";
}

export function criarClienteBackend(opcoes: OpcoesDoCliente): ClienteBackend {
  const agora = opcoes.agora ?? (() => Date.now());

  function requisitar(
    requisicao: RequisicaoSemLeitura,
  ): Promise<Resultado<undefined>>;
  function requisitar<T>(
    requisicao: RequisicaoComLeitura<T>,
  ): Promise<Resultado<T>>;
  async function requisitar(
    requisicao: RequisicaoSemLeitura | RequisicaoComLeitura<unknown>,
  ): Promise<Resultado<unknown>> {
    const inicio = agora();
    const registrar = (
      parcial: Pick<EventoDeLog, "status" | "internalCode">,
    ): void => {
      try {
        opcoes.registrar?.({
          metodo: requisicao.metodo,
          rota: requisicao.rotaLog ?? ROTA_NAO_REGISTRADA,
          duracaoMs: agora() - inicio,
          ...parcial,
        });
      } catch {
        // Logging must never break the client, which never throws.
      }
    };
    const terminar = (
      falha: PainelFailure,
      parcial: Pick<EventoDeLog, "status" | "internalCode"> = {},
    ): Resultado<never> => {
      registrar(parcial);
      return falhou(falha);
    };

    if (!caminhoSeguro(requisicao.caminho)) {
      // Programming error, never user input: do not echo the path.
      return terminar({ tipo: "desconhecida" });
    }

    const ehLeitura = requisicao.metodo === "GET";
    const cabecalhos: Record<string, string> = { Accept: "application/json" };
    if (requisicao.corpo !== undefined) {
      cabecalhos["Content-Type"] = "application/json";
    }
    if (requisicao.token !== undefined) {
      cabecalhos.Authorization = `Bearer ${requisicao.token}`;
    }
    if (
      requisicao.caminho.startsWith(PREFIXO_GESTOR) &&
      opcoes.chavePainel !== undefined &&
      opcoes.chavePainel !== ""
    ) {
      // With a key the panel always vouches for the call. Without a usable IP the backend puts it
      // in its fixed `painel-sem-ip` bucket instead of keying it by the panel host's shared address.
      cabecalhos[CABECALHO_CHAVE_PAINEL] = opcoes.chavePainel;
      const ip =
        lerIpUnico(requisicao.ipCliente) ?? (await ipDoProvedor(opcoes.ipDaRequisicao));
      if (ip !== undefined) cabecalhos[CABECALHO_IP_CLIENTE] = ip;
    }

    let texto: string | null;
    let status: number;
    let retryAfter: string | null;
    try {
      const resposta = await opcoes.fetch(
        montarUrl(opcoes.baseUrl, requisicao.caminho, requisicao.consulta),
        {
          method: requisicao.metodo,
          headers: cabecalhos,
          // A FormData body sets its own multipart Content-Type (with the boundary).
          body:
            requisicao.formulario !== undefined
              ? requisicao.formulario
              : requisicao.corpo === undefined
                ? undefined
                : JSON.stringify(requisicao.corpo),
          cache: "no-store",
          // A redirect would forward the bearer token to another host.
          redirect: "error",
          signal: AbortSignal.timeout(
            ehLeitura ? TIMEOUT_LEITURA_MS : TIMEOUT_MUTACAO_MS,
          ),
        },
      );
      status = resposta.status;
      retryAfter = resposta.headers.get("Retry-After");
      texto = await lerCorpoLimitado(resposta, limiteDoCorpo(requisicao.limiteCorpoBytes));
    } catch (erro) {
      return terminar({ tipo: ehTimeout(erro) ? "tempoEsgotado" : "semConexao" });
    }

    if (texto === null) return terminar({ tipo: "respostaInvalida" }, { status });

    let json: unknown;
    let jsonValido = false;
    if (texto !== "") {
      try {
        json = JSON.parse(texto);
        jsonValido = true;
      } catch {
        jsonValido = false;
      }
    }

    if (status < 200 || status > 299) {
      const envelope = jsonValido ? lerEnvelope(json) : null;
      return terminar(mapearErro(status, envelope, retryAfter), {
        status,
        ...(envelope?.internalCode === undefined
          ? {}
          : { internalCode: envelope.internalCode }),
      });
    }

    if (requisicao.ler === undefined) {
      registrar({ status });
      return ok(undefined);
    }
    if (!jsonValido) return terminar({ tipo: "respostaInvalida" }, { status });
    let valor: unknown;
    try {
      valor = requisicao.ler(json, status);
    } catch {
      valor = undefined;
    }
    if (valor === undefined) {
      return terminar({ tipo: "respostaInvalida" }, { status });
    }
    registrar({ status });
    return ok(valor);
  }

  return { requisitar };
}
