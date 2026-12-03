// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EventoDeLog } from "@/server/api/client";
import type { Resultado } from "@/server/api/falhas";
import type { SessaoPainel } from "@/server/session/dal";

import { criarFotoHttp, LIMITE_CORPO_ERRO_FOTO_BYTES, TIMEOUT_FOTO_MS } from "./foto-http";
import { servirFoto } from "./fotos";
import { MAX_BYTES_FOTO } from "./regras-foto";

const mocks = vi.hoisted(() => ({ executarComSessao: vi.fn() }));
vi.mock("@/server/session/dal", () => ({ executarComSessaoSelada: mocks.executarComSessao }));

const BASE = "https://api.exemplo.test";
const TOKEN = "TOKEN-SENTINELA-123";
const MENSAGEM_SERVIDOR = "MENSAGEM-SENTINELA-DO-SERVIDOR";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

type Chamada = { url: string; init: RequestInit };

function imagem(bytes: Uint8Array, tipo = "image/png", extra: Record<string, string> = {}): Response {
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: { "Content-Type": tipo, ...extra },
  });
}

function erro(status: number, internalCode: string, extra: Record<string, string> = {}): Response {
  return new Response(
    JSON.stringify({ statusCode: status, message: MENSAGEM_SERVIDOR, internalCode }),
    { status, headers: { "Content-Type": "application/json", ...extra } },
  );
}

/** A body delivered in chunks, which records whether it was cancelled and how much was pulled. */
function emPedacos(tamanhoDoPedaco: number, quantidade: number) {
  const estado = { cancelado: false, enviados: 0 };
  const corpo = new ReadableStream<Uint8Array>(
    {
      pull(controle) {
        if (estado.enviados >= quantidade) {
          controle.close();
          return;
        }
        const pedaco = new Uint8Array(tamanhoDoPedaco);
        if (estado.enviados === 0) pedaco.set(PNG);
        estado.enviados += 1;
        controle.enqueue(pedaco);
      },
      cancel() {
        estado.cancelado = true;
      },
    },
    { highWaterMark: 0 },
  );
  return { corpo, estado };
}

function montar(resposta: (init: RequestInit) => Response | Promise<Response>) {
  const chamadas: Chamada[] = [];
  const eventos: EventoDeLog[] = [];
  const falso = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    chamadas.push({ url: String(url), init: init ?? {} });
    return resposta(init ?? {});
  });
  const fotos = criarFotoHttp(
    { baseUrl: BASE, fetch: falso as unknown as typeof fetch, registrar: (e) => eventos.push(e) },
    TOKEN,
  );
  return { fotos, chamadas, eventos };
}

function falha<T>(r: Resultado<T>) {
  return r.ok ? "ok" : r.falha;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("criarFotoHttp: request", () => {
  it("sends a GET to the fixed route with only the bearer and Accept, no redirect, no cache", async () => {
    const relogio = vi.spyOn(AbortSignal, "timeout");
    const { fotos, chamadas } = montar(() => imagem(PNG));

    await fotos.foto("42");

    expect(chamadas).toHaveLength(1);
    const [{ url, init }] = chamadas;
    expect(url).toBe(`${BASE}/gestor/imagens/42`);
    expect(init.method).toBe("GET");
    expect(init.headers).toEqual({
      Accept: "image/jpeg, image/png",
      Authorization: `Bearer ${TOKEN}`,
    });
    expect(init.redirect).toBe("error");
    expect(init.cache).toBe("no-store");
    expect(init.body).toBeUndefined();
    expect(relogio).toHaveBeenCalledWith(TIMEOUT_FOTO_MS);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("does not double the slash of a base URL", async () => {
    const chamadas: string[] = [];
    const fotos = criarFotoHttp(
      {
        baseUrl: `${BASE}/`,
        fetch: (async (url: string) => {
          chamadas.push(url);
          return imagem(PNG);
        }) as unknown as typeof fetch,
      },
      TOKEN,
    );

    await fotos.foto("1");

    expect(chamadas).toEqual([`${BASE}/gestor/imagens/1`]);
  });

  it("accepts the largest backend id shape (19 digits)", async () => {
    const { fotos, chamadas } = montar(() => imagem(PNG));

    await fotos.foto("1234567890123456789");

    expect(chamadas).toHaveLength(1);
  });

  it.each([
    "",
    "0",
    "01",
    "11-1",
    "abc",
    "-1",
    "1.0",
    "1/2",
    "..",
    "1?x=1",
    "%31",
    " 1",
    "1\n",
    "http://evil.test/1",
    "12345678901234567890",
  ])("refuses the id %j without a request", async (id) => {
    const { fotos, chamadas } = montar(() => imagem(PNG));

    expect(falha(await fotos.foto(id))).toEqual({ tipo: "requisicaoInvalida", campos: ["id"] });
    expect(chamadas).toHaveLength(0);
  });
});

describe("criarFotoHttp: success", () => {
  it.each([
    ["image/png", PNG],
    ["image/jpeg", JPEG],
    ["IMAGE/JPEG; charset=binary", JPEG],
  ])("returns the buffered bytes of %s with an allow-listed type", async (tipo, bytes) => {
    const { fotos } = montar(() => imagem(bytes, tipo, { "X-Extra": "x" }));

    const resultado = await fotos.foto("1");

    expect(resultado).toEqual({
      ok: true,
      valor: { bytes, contentType: tipo.toLowerCase().split(";")[0] },
    });
  });

  it("joins a chunked body in order", async () => {
    const { corpo } = emPedacos(PNG.byteLength, 3);
    const { fotos } = montar(
      () => new Response(corpo, { headers: { "Content-Type": "image/png" } }),
    );

    const resultado = await fotos.foto("1");

    expect(resultado.ok && resultado.valor.bytes.byteLength).toBe(PNG.byteLength * 3);
    expect(resultado.ok && Array.from(resultado.valor.bytes.slice(0, PNG.byteLength))).toEqual(
      Array.from(PNG),
    );
  });

  it("accepts a body exactly at the cap", async () => {
    const bytes = new Uint8Array(MAX_BYTES_FOTO);
    bytes.set(PNG);
    const { fotos } = montar(() => imagem(bytes));

    const resultado = await fotos.foto("1");

    expect(resultado.ok && resultado.valor.bytes.byteLength).toBe(MAX_BYTES_FOTO);
  });
});

describe("criarFotoHttp: the answer is not trusted", () => {
  it.each(["text/html", "image/svg+xml", "image/gif", "application/json", ""])(
    "refuses the content type %j and cancels the body unread",
    async (tipo) => {
      const { corpo, estado } = emPedacos(1024, 5);
      const { fotos } = montar(() => new Response(corpo, { headers: { "Content-Type": tipo } }));

      expect(falha(await fotos.foto("1"))).toEqual({ tipo: "respostaInvalida" });
      expect(estado).toEqual({ cancelado: true, enviados: 0 });
    },
  );

  it("refuses a declared length above the cap without reading", async () => {
    const { corpo, estado } = emPedacos(1024, 5);
    const { fotos } = montar(
      () =>
        new Response(corpo, {
          headers: { "Content-Type": "image/png", "Content-Length": String(MAX_BYTES_FOTO + 1) },
        }),
    );

    expect(falha(await fotos.foto("1"))).toEqual({ tipo: "respostaInvalida" });
    expect(estado).toEqual({ cancelado: true, enviados: 0 });
  });

  it("stops reading as soon as the stream passes the cap, whatever the declared length says", async () => {
    const pedaco = 1024 * 1024;
    const { corpo, estado } = emPedacos(pedaco, 100);
    const { fotos } = montar(
      () =>
        new Response(corpo, { headers: { "Content-Type": "image/png", "Content-Length": "10" } }),
    );

    expect(falha(await fotos.foto("1"))).toEqual({ tipo: "respostaInvalida" });
    expect(estado.cancelado).toBe(true);
    expect(estado.enviados).toBe(MAX_BYTES_FOTO / pedaco + 1);
  });

  it.each([
    ["HTML declared as PNG", new TextEncoder().encode("<html></html>"), "image/png"],
    ["JPEG declared as PNG", JPEG, "image/png"],
    ["PNG declared as JPEG", PNG, "image/jpeg"],
    ["an empty body", new Uint8Array(0), "image/png"],
  ])("refuses %s", async (_nome, bytes, tipo) => {
    const { fotos } = montar(() => imagem(bytes, tipo));

    expect(falha(await fotos.foto("1"))).toEqual({ tipo: "respostaInvalida" });
  });

  it.each([201, 206])("refuses the success status %i even with image bytes", async (status) => {
    const { fotos } = montar(
      () => new Response(new Uint8Array(PNG), { status, headers: { "Content-Type": "image/png" } }),
    );

    expect(falha(await fotos.foto("1"))).toEqual({ tipo: "respostaInvalida" });
  });
});

describe("criarFotoHttp: errors", () => {
  it.each([
    [400, "VALIDACAO_FALHOU", { tipo: "requisicaoInvalida", campos: [] }],
    [401, "NAO_AUTENTICADO", { tipo: "naoAutenticado" }],
    [403, "ACESSO_NEGADO", { tipo: "acessoNegado" }],
    [404, "RECURSO_NAO_ENCONTRADO", { tipo: "naoEncontrado" }],
    [500, "ERRO_INTERNO", { tipo: "servidor" }],
    [503, "SERVICO_INDISPONIVEL", { tipo: "servicoIndisponivel" }],
  ])("maps %i %s without the server text", async (status, codigo, esperado) => {
    const { fotos } = montar(() => erro(status, codigo));

    const resultado = await fotos.foto("1");

    expect(falha(resultado)).toEqual(esperado);
    expect(JSON.stringify(resultado)).not.toContain(MENSAGEM_SERVIDOR);
  });

  it("keeps the wait of a 429", async () => {
    const { fotos } = montar(() => erro(429, "LIMITE_EXCEDIDO", { "Retry-After": "30" }));

    expect(falha(await fotos.foto("1"))).toEqual({ tipo: "limiteExcedido", segundos: 30 });
  });

  it("keeps the wait of a 503 (no free photo slot) and does not retry by itself", async () => {
    const { fotos, chamadas } = montar(() =>
      erro(503, "SERVICO_INDISPONIVEL", { "Retry-After": "5" }),
    );

    expect(falha(await fotos.foto("1"))).toEqual({ tipo: "servicoIndisponivel", segundos: 5 });
    expect(chamadas).toHaveLength(1);
  });

  it("a 503 without an envelope is still unavailable", async () => {
    const { fotos } = montar(
      () => new Response("<html>", { status: 503, headers: { "Retry-After": "7" } }),
    );

    expect(falha(await fotos.foto("1"))).toEqual({ tipo: "servicoIndisponivel", segundos: 7 });
  });

  it("cancels an oversize error body and decides by the status", async () => {
    const { corpo, estado } = emPedacos(LIMITE_CORPO_ERRO_FOTO_BYTES, 10);
    const { fotos } = montar(() => new Response(corpo, { status: 404 }));

    expect(falha(await fotos.foto("1"))).toEqual({ tipo: "naoEncontrado" });
    expect(estado.cancelado).toBe(true);
  });

  it("a network failure (a refused redirect included) is semConexao", async () => {
    const { fotos } = montar(() => Promise.reject(new TypeError(`redirect ${BASE}`)));

    expect(falha(await fotos.foto("1"))).toEqual({ tipo: "semConexao" });
  });

  it("a timeout while waiting for the headers is tempoEsgotado", async () => {
    const { fotos } = montar(() => Promise.reject(new DOMException("x", "TimeoutError")));

    expect(falha(await fotos.foto("1"))).toEqual({ tipo: "tempoEsgotado" });
  });

  it("the same signal aborts a body that stalls", async () => {
    const controle = new AbortController();
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(controle.signal);
    const { fotos } = montar((init) => {
      const corpo = new ReadableStream<Uint8Array>({
        start(fluxo) {
          fluxo.enqueue(new Uint8Array(PNG));
          init.signal?.addEventListener("abort", () => fluxo.error(init.signal?.reason));
        },
      });
      return new Response(corpo, { headers: { "Content-Type": "image/png" } });
    });

    const pendente = fotos.foto("1");
    await Promise.resolve();
    controle.abort(new DOMException("x", "TimeoutError"));

    expect(falha(await pendente)).toEqual({ tipo: "tempoEsgotado" });
  });

  it("logs only the route template, status, code and duration", async () => {
    const { fotos, eventos } = montar(() => erro(404, "RECURSO_NAO_ENCONTRADO"));

    await fotos.foto("987654");

    expect(eventos).toEqual([
      {
        metodo: "GET",
        rota: "/gestor/imagens/:id",
        status: 404,
        internalCode: "RECURSO_NAO_ENCONTRADO",
        duracaoMs: expect.any(Number),
      },
    ]);
    expect(JSON.stringify(eventos)).not.toContain("987654");
  });
});

describe("photo route with the HTTP adapter", () => {
  function ligar(resposta: () => Response) {
    const montado = montar(resposta);
    mocks.executarComSessao.mockImplementation(
      (fn: (sessao: SessaoPainel) => Promise<Resultado<unknown>>) =>
        fn({ repositorio: montado.fotos } as unknown as SessaoPainel),
    );
    return montado;
  }

  it.each([403, 404])("a foreign or unknown photo stays %i, never bytes", async (status) => {
    ligar(
      () =>
        new Response(new Uint8Array(PNG), { status, headers: { "Content-Type": "image/png" } }),
    );

    const resposta = await servirFoto(Promise.resolve({ id: "999" }));

    expect(resposta.status).toBe(status);
    expect(await resposta.text()).toBe("");
  });

  it("propagates 503 with Retry-After and none of the upstream headers", async () => {
    ligar(() =>
      erro(503, "SERVICO_INDISPONIVEL", { "Retry-After": "5", "Set-Cookie": "a=b" }),
    );

    const resposta = await servirFoto(Promise.resolve({ id: "1" }));

    expect(resposta.status).toBe(503);
    expect(resposta.headers.get("retry-after")).toBe("5");
    expect(resposta.headers.get("set-cookie")).toBeNull();
    expect(resposta.headers.get("content-type")).toBeNull();
  });

  it("re-applies its own headers over whatever the backend sent", async () => {
    ligar(() =>
      imagem(PNG, "image/png", {
        "Cache-Control": "public, max-age=86400",
        "Content-Disposition": "attachment; filename=x.html",
        ETag: '"x"',
        "Set-Cookie": "a=b",
      }),
    );

    const resposta = await servirFoto(Promise.resolve({ id: "1" }));

    expect(resposta.status).toBe(200);
    expect(Object.fromEntries(resposta.headers)).toEqual({
      "cache-control": "private, no-store",
      "content-disposition": "inline",
      "content-length": String(PNG.byteLength),
      "content-security-policy": "default-src 'none'; sandbox",
      "content-type": "image/png",
      "cross-origin-resource-policy": "same-origin",
      vary: "Cookie",
      "x-content-type-options": "nosniff",
    });
  });
});
