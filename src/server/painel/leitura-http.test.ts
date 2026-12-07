// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { criarClienteBackend, TIMEOUT_LEITURA_MS, type EventoDeLog } from "@/server/api/client";
import type { Resultado } from "@/server/api/falhas";

import type { FiltroFila } from "./dominio";
import { criarLeituraHttp, LIMITE_CORPO_OCORRENCIAS_BYTES, type LeituraDoPainel } from "./leitura-http";

const BASE = "https://api.exemplo.test";
const CHAVE_PAINEL = "CHAVE-SENTINELA-0123456789-abcdefghijkl";
const TOKEN = "TOKEN-SENTINELA-123";
const MENSAGEM_SERVIDOR = "MENSAGEM-SENTINELA-DO-SERVIDOR";
const CODIGO = "7K2MQ9XT";

type Chamada = { url: string; init: RequestInit };

function json(corpo: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json", ...extra },
  });
}

function erro(status: number, internalCode: string, extra: Record<string, string> = {}): Response {
  return json({ statusCode: status, message: MENSAGEM_SERVIDOR, internalCode }, status, extra);
}

function montar(resposta: Response | (() => Promise<Response>)) {
  const chamadas: Chamada[] = [];
  const eventos: EventoDeLog[] = [];
  const falso = vi.fn((url: string | URL | Request, init?: RequestInit) => {
    chamadas.push({ url: String(url), init: init ?? {} });
    return typeof resposta === "function" ? resposta() : Promise.resolve(resposta.clone());
  });
  const cliente = criarClienteBackend({
    baseUrl: BASE,
    fetch: falso as unknown as typeof fetch,
    chavePainel: CHAVE_PAINEL,
    registrar: (evento) => eventos.push(evento),
  });
  return { leitura: criarLeituraHttp(cliente, TOKEN), chamadas, eventos };
}

function tipo<T>(r: Resultado<T>): string {
  return r.ok ? "ok" : r.falha.tipo;
}

const CATEGORIA = { id: 1, codigo: "BURACO", nome: "Buraco" };

const RESUMO = {
  id: 42,
  categoria: CATEGORIA,
  status: "EM_ANDAMENTO",
  relatos: 3,
  criadoEm: "2026-11-20T10:00:00.123Z",
  atualizadoEm: "2026-11-21T10:00:00Z",
  numeroProtocolo: "2026/12345",
};

const RESUMO_DOMINIO = {
  id: 42,
  categoria: CATEGORIA,
  status: "EM_ANDAMENTO",
  relatos: 3,
  criadoEm: "2026-11-20T10:00:00.123Z",
  numeroProtocolo: "2026/12345",
};

const PAGINA = { itens: [RESUMO], total: 1, totaisPorAba: { abertas: 1, encerradas: 0 } };

const DETALHE = {
  ...RESUMO,
  versao: 0,
  raioAgrupamentoMetros: 50,
  totalOcorrencias: 3,
  transicoesPermitidas: ["RESOLVIDA", "REJEITADA"],
  historico: [
    { status: "ABERTA", em: "2026-11-20T10:00:00Z" },
    {
      status: "EM_ANDAMENTO",
      statusAnterior: "ABERTA",
      em: "2026-11-21T10:00:00Z",
      gestorNome: "Maria Silva",
      motivo: "MOTIVO-SENTINELA",
    },
  ],
  unioes: [{ demandaId: 41, em: "2026-11-21T10:00:00.123456Z", gestorNome: "Maria Silva" }],
};

const OCORRENCIA = {
  id: 101,
  criadoEm: "2026-11-20T10:00:00Z",
  descricao: "Buraco grande",
  precisaoGps: 8.5,
  distanciaMetros: 12,
  identificada: false,
  origem: "REVISAO",
  revisadaPor: "Maria Silva",
  imagens: [{ id: 501 }, { id: 502 }],
};

const FILTRO: FiltroFila = { aba: "abertas", pagina: 1, tamanho: 50 };
const PAG = { pagina: 1, tamanho: 10 };

type Leitura = (l: LeituraDoPainel) => Promise<Resultado<unknown>>;

const LEITURAS: ReadonlyArray<[string, Leitura, string, string, unknown, string]> = [
  ["contadores", (l) => l.contadores(), "GET", "/gestor/contadores", { demandasNaoEncerradas: 1, revisoes: 0 }, "/gestor/contadores"],
  ["categorias", (l) => l.categorias(), "GET", "/gestor/categorias", [CATEGORIA], "/gestor/categorias"],
  ["fila", (l) => l.fila(FILTRO), "GET", "/gestor/demandas?aba=abertas&pagina=1&tamanho=50", PAGINA, "/gestor/demandas"],
  ["demandaPorCodigo", (l) => l.demandaPorCodigo(CODIGO), "POST", "/gestor/demandas/por-codigo", { id: 42 }, "/gestor/demandas/por-codigo"],
  ["demanda", (l) => l.demanda(42), "GET", "/gestor/demandas/42", DETALHE, "/gestor/demandas/:id"],
  ["ocorrencias", (l) => l.ocorrencias(42, PAG), "GET", "/gestor/demandas/42/ocorrencias?pagina=1&tamanho=10", { itens: [OCORRENCIA], total: 1 }, "/gestor/demandas/:id/ocorrencias"],
];

describe.each(LEITURAS)("%s: request and failures", (_nome, chamar, metodo, caminho, corpo, rotaLog) => {
  it("fixed route, bearer, the client's panel key but no IP from the adapter, redirect error, no-store, abort signal", async () => {
    const espiao = vi.spyOn(AbortSignal, "timeout");
    const { leitura, chamadas, eventos } = montar(json(corpo));

    expect(tipo(await chamar(leitura))).toBe("ok");

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.url).toBe(`${BASE}${caminho}`);
    expect(chamadas[0]?.init.method).toBe(metodo);
    expect(chamadas[0]?.init.redirect).toBe("error");
    expect(chamadas[0]?.init.cache).toBe("no-store");
    expect(chamadas[0]?.init.signal).toBeInstanceOf(AbortSignal);
    if (metodo === "GET") {
      expect(espiao).toHaveBeenCalledWith(TIMEOUT_LEITURA_MS);
      expect(chamadas[0]?.init.body).toBeUndefined();
    }
    expect(chamadas[0]?.init.headers).toEqual({
      Accept: "application/json",
      Authorization: `Bearer ${TOKEN}`,
      ...(metodo === "POST" ? { "Content-Type": "application/json" } : {}),
      // The client adds the key on every /gestor/** call; the IP comes from the request scope.
      "X-Repara-Painel-Chave": CHAVE_PAINEL,
    });
    expect(eventos).toHaveLength(1);
    expect(eventos[0]?.rota).toBe(rotaLog);
    expect(JSON.stringify(eventos)).not.toContain(TOKEN);
    expect(JSON.stringify(eventos)).not.toContain(CODIGO);
    espiao.mockRestore();
  });

  it.each([
    [401, "NAO_AUTENTICADO", "naoAutenticado"],
    [403, "ACESSO_NEGADO", "acessoNegado"],
    [404, "RECURSO_NAO_ENCONTRADO", "naoEncontrado"],
    [400, "VALIDACAO_FALHOU", "requisicaoInvalida"],
    [429, "LIMITE_EXCEDIDO", "limiteExcedido"],
    [503, "SERVICO_INDISPONIVEL", "servicoIndisponivel"],
    [500, "ERRO_INTERNO", "servidor"],
  ])("%i %s becomes %s without the server text", async (status, codigo, esperado) => {
    const { leitura } = montar(erro(status, codigo));

    const r = await chamar(leitura);

    expect(tipo(r)).toBe(esperado);
    expect(JSON.stringify(r)).not.toContain(MENSAGEM_SERVIDOR);
  });

  it("a rejected fetch is semConexao and a timeout is tempoEsgotado", async () => {
    const queda = montar(() => Promise.reject(new TypeError("falhou")));
    expect(tipo(await chamar(queda.leitura))).toBe("semConexao");

    const lenta = montar(() => Promise.reject(new DOMException("tempo", "TimeoutError")));
    expect(tipo(await chamar(lenta.leitura))).toBe("tempoEsgotado");
  });

  it.each([
    ["null", "null"],
    ["a string", '"x"'],
    ["an empty object", "{}"],
    ["not JSON", "<html>"],
    ["empty", ""],
  ])("a 200 with %s is respostaInvalida", async (_caso, texto) => {
    const { leitura } = montar(new Response(texto, { status: 200 }));

    expect(tipo(await chamar(leitura))).toBe("respostaInvalida");
  });
});

describe("suportaBairro", () => {
  it("is false and bairro is never sent", async () => {
    const { leitura, chamadas } = montar(json(PAGINA));

    expect(leitura.suportaBairro).toBe(false);
    await leitura.fila({ ...FILTRO, bairro: "Centro" });

    expect(chamadas[0]?.url).not.toContain("bairro");
    expect(chamadas[0]?.url).not.toContain("Centro");
  });
});

describe("contadores and categorias", () => {
  it("reads the counters and drops unknown fields", async () => {
    const r = await montar(json({ demandasNaoEncerradas: 12, revisoes: 3, extra: 1 })).leitura.contadores();

    expect(r).toEqual({ ok: true, valor: { demandasNaoEncerradas: 12, revisoes: 3 } });
  });

  it.each([
    { demandasNaoEncerradas: -1, revisoes: 0 },
    { demandasNaoEncerradas: 1.5, revisoes: 0 },
    { demandasNaoEncerradas: "1", revisoes: 0 },
    { demandasNaoEncerradas: 1 },
  ])("refuses the counters %j", async (corpo) => {
    expect(tipo(await montar(json(corpo)).leitura.contadores())).toBe("respostaInvalida");
  });

  it("keeps the backend order of the categories and accepts an empty list", async () => {
    const outra = { id: 2, codigo: "ESGOTO", nome: "Esgoto" };

    expect(await montar(json([outra, CATEGORIA])).leitura.categorias()).toEqual({ ok: true, valor: [outra, CATEGORIA] });
    expect(await montar(json([])).leitura.categorias()).toEqual({ ok: true, valor: [] });
  });

  it.each([
    [{ ...CATEGORIA, id: 0 }],
    [{ ...CATEGORIA, id: "1" }],
    [{ ...CATEGORIA, codigo: "" }],
    [{ ...CATEGORIA, nome: null }],
    [{ ...CATEGORIA, nome: "x".repeat(241) }],
    [CATEGORIA, null],
  ])("one bad category invalidates the list: %j", async (...itens) => {
    expect(tipo(await montar(json(itens)).leitura.categorias())).toBe("respostaInvalida");
  });
});

describe("fila", () => {
  it("reads a page, omitting atualizadoEm and absent optionals", async () => {
    const encerrada = { ...RESUMO, id: 7, status: "RESOLVIDA", encerradoEm: "2026-11-22T10:00:00Z", numeroProtocolo: undefined };
    const r = await montar(json({ ...PAGINA, itens: [RESUMO, encerrada], total: 2 })).leitura.fila(FILTRO);

    expect(r).toStrictEqual({
      ok: true,
      valor: {
        itens: [
          RESUMO_DOMINIO,
          { id: 7, categoria: CATEGORIA, status: "RESOLVIDA", relatos: 3, criadoEm: RESUMO.criadoEm, encerradoEm: "2026-11-22T10:00:00Z" },
        ],
        total: 2,
        totaisPorAba: { abertas: 1, encerradas: 0 },
      },
    });
  });

  it("reads the approximate address (backend V16), trimmed", async () => {
    const comEndereco = { ...RESUMO, endereco: " Avenida Venâncio Aires ", bairro: "Zona Norte" };
    const r = await montar(json({ ...PAGINA, itens: [comEndereco] })).leitura.fila(FILTRO);

    expect(r).toStrictEqual({
      ok: true,
      valor: {
        itens: [{ ...RESUMO_DOMINIO, endereco: "Avenida Venâncio Aires", bairro: "Zona Norte" }],
        total: 1,
        totaisPorAba: { abertas: 1, encerradas: 0 },
      },
    });
  });

  it.each([
    ["blank street", { endereco: "  ", bairro: "Centro" }, {}],
    ["street too long", { endereco: "R".repeat(161), bairro: "Centro" }, {}],
    ["street not text", { endereco: 12, bairro: "Centro" }, {}],
    ["neighbourhood without a street", { bairro: "Centro" }, {}],
    ["bad neighbourhood only", { endereco: "Rua Sepé", bairro: "B".repeat(121) }, { endereco: "Rua Sepé" }],
  ])("drops a bad address without failing the page: %s", async (_nome, extra, esperado) => {
    const r = await montar(json({ ...PAGINA, itens: [{ ...RESUMO, ...extra }] })).leitura.fila(FILTRO);

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.itens[0]).toStrictEqual({ ...RESUMO_DOMINIO, ...esperado });
  });

  it("sends every filter", async () => {
    const { leitura, chamadas } = montar(json(PAGINA));

    await leitura.fila({ aba: "encerradas", status: "REJEITADA", categoriaId: 3, q: "2026/1", pagina: 2, tamanho: 50 });

    expect(chamadas[0]?.url).toBe(
      `${BASE}/gestor/demandas?aba=encerradas&status=REJEITADA&categoriaId=3&q=2026%2F1&pagina=2&tamanho=50`,
    );
  });

  it.each([
    ["' OR 1=1 --", "%27+OR+1%3D1+--"],
    ["%", "%25"],
    ["_\\", "_%5C"],
    ["a&b=c", "a%26b%3Dc"],
    ["../x", "..%2Fx"],
    ["#x?y", "%23x%3Fy"],
  ])("q %j travels as an encoded parameter (requirement 13)", async (q, codificado) => {
    const { leitura, chamadas, eventos } = montar(json(PAGINA));

    await leitura.fila({ ...FILTRO, q });

    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/demandas?aba=abertas&q=${codificado}&pagina=1&tamanho=50`);
    expect(eventos[0]?.rota).toBe("/gestor/demandas");
  });

  it("cleans q with the backend rules and leaves a blank one out", async () => {
    const sujo = montar(json(PAGINA));
    await sujo.leitura.fila({ ...FILTRO, q: ` a\u200Bb${"\u{1f600}".repeat(120)} ` });
    const enviado = new URL(sujo.chamadas[0]?.url ?? "").searchParams.get("q");
    expect(enviado).toBe(`ab${"\u{1f600}".repeat(98)}`);

    const vazio = montar(json(PAGINA));
    await vazio.leitura.fila({ ...FILTRO, q: " \u200B " });
    expect(vazio.chamadas[0]?.url).toBe(`${BASE}/gestor/demandas?aba=abertas&pagina=1&tamanho=50`);
  });

  it.each([
    [201, 50],
    [101, 100],
    [10_001, 1],
  ])("page %i of %i (offset 10 000) is sent", async (pagina, tamanho) => {
    const { leitura, chamadas } = montar(json({ ...PAGINA, itens: [] }));

    expect(tipo(await leitura.fila({ ...FILTRO, pagina, tamanho }))).toBe("ok");
    expect(chamadas).toHaveLength(1);
  });

  it.each([
    [202, 50, "pagina"],
    [10_002, 1, "pagina"],
    [0, 50, "pagina"],
    [1.5, 50, "pagina"],
    [1, 0, "tamanho"],
    [1, 101, "tamanho"],
  ])("page %d of %d is refused without a request", async (pagina, tamanho, campo) => {
    const { leitura, chamadas } = montar(json(PAGINA));

    expect(await leitura.fila({ ...FILTRO, pagina, tamanho })).toEqual({
      ok: false,
      falha: { tipo: "requisicaoInvalida", campos: [campo] },
    });
    expect(chamadas).toHaveLength(0);
  });

  it.each([
    ["no totals", { itens: [], total: 0 }],
    ["negative total", { ...PAGINA, total: -1 }],
    ["bad tab total", { ...PAGINA, totaisPorAba: { abertas: 1 } }],
    ["itens not a list", { ...PAGINA, itens: {} }],
    ["unknown status", { ...PAGINA, itens: [{ ...RESUMO, status: "NOVA" }] }],
    ["id as string", { ...PAGINA, itens: [{ ...RESUMO, id: "42" }] }],
    ["unsafe id", { ...PAGINA, itens: [{ ...RESUMO, id: 2 ** 53 }] }],
    ["no category", { ...PAGINA, itens: [{ ...RESUMO, categoria: undefined }] }],
    ["negative relatos", { ...PAGINA, itens: [{ ...RESUMO, relatos: -1 }] }],
    ["bad instant", { ...PAGINA, itens: [{ ...RESUMO, criadoEm: "ontem" }] }],
    ["instant without Z", { ...PAGINA, itens: [{ ...RESUMO, criadoEm: "2026-11-20T10:00:00" }] }],
    ["null encerradoEm", { ...PAGINA, itens: [{ ...RESUMO, encerradoEm: null }] }],
    ["empty protocol", { ...PAGINA, itens: [{ ...RESUMO, numeroProtocolo: "" }] }],
  ])("a page with %s is respostaInvalida", async (_caso, corpo) => {
    expect(tipo(await montar(json(corpo)).leitura.fila(FILTRO))).toBe("respostaInvalida");
  });

  it("more items than asked for is respostaInvalida", async () => {
    const { leitura } = montar(json({ ...PAGINA, itens: [RESUMO, RESUMO] }));

    expect(tipo(await leitura.fila({ ...FILTRO, tamanho: 1 }))).toBe("respostaInvalida");
  });

  it("429 keeps the wait of Retry-After", async () => {
    const { leitura } = montar(erro(429, "LIMITE_EXCEDIDO", { "Retry-After": "12" }));

    expect(await leitura.fila(FILTRO)).toEqual({ ok: false, falha: { tipo: "limiteExcedido", segundos: 12 } });
  });
});

describe("demandaPorCodigo", () => {
  it("sends the code only in the body and returns only the id", async () => {
    const { leitura, chamadas, eventos } = montar(json({ id: 42, extra: "x" }));

    expect(await leitura.demandaPorCodigo(CODIGO)).toStrictEqual({ ok: true, valor: { id: 42 } });
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/demandas/por-codigo`);
    expect(chamadas[0]?.init.body).toBe(JSON.stringify({ codigo: CODIGO }));
    expect(JSON.stringify(eventos)).not.toContain(CODIGO);
  });

  it.each(["", "   ", "x".repeat(65)])("refuses the code %j without a request", async (codigo) => {
    const { leitura, chamadas } = montar(json({ id: 42 }));

    expect(tipo(await leitura.demandaPorCodigo(codigo))).toBe("requisicaoInvalida");
    expect(chamadas).toHaveLength(0);
  });

  it.each([{ id: 0 }, { id: "42" }, { demandaId: 42 }])("refuses the answer %j", async (corpo) => {
    expect(tipo(await montar(json(corpo)).leitura.demandaPorCodigo(CODIGO))).toBe("respostaInvalida");
  });
});

describe("demanda", () => {
  it("maps versao to a string and drops what the domain does not have", async () => {
    const r = await montar(json(DETALHE)).leitura.demanda(42);

    expect(r).toStrictEqual({
      ok: true,
      valor: {
        ...RESUMO_DOMINIO,
        versao: "0",
        raioAgrupamentoMetros: 50,
        totalOcorrencias: 3,
        transicoesPermitidas: ["RESOLVIDA", "REJEITADA"],
        historico: [
          { status: "ABERTA", em: "2026-11-20T10:00:00Z" },
          {
            status: "EM_ANDAMENTO",
            statusAnterior: "ABERTA",
            em: "2026-11-21T10:00:00Z",
            gestorNome: "Maria Silva",
            motivo: "MOTIVO-SENTINELA",
          },
        ],
        unioes: [{ demandaId: 41, em: "2026-11-21T10:00:00.123456Z", gestorNome: "Maria Silva" }],
      },
    });
  });

  it("reads the direct unions in the order given, with and without a protocol", async () => {
    const unioes = [
      { demandaId: 41, numeroProtocolo: "2026/41", em: "2026-11-21T10:00:00Z", gestorNome: "Maria Silva" },
      { demandaId: 39, em: "2026-11-20T10:00:00.5Z", gestorNome: "João" },
    ];

    const r = await montar(json({ ...DETALHE, unioes })).leitura.demanda(42);

    expect(r.ok && r.valor.unioes).toStrictEqual(unioes);
  });

  it("reads an empty list of unions", async () => {
    const r = await montar(json({ ...DETALHE, unioes: [] })).leitura.demanda(42);

    expect(r.ok && r.valor.unioes).toStrictEqual([]);
  });

  it.each([
    ["no unioes", { unioes: undefined }],
    ["unioes null", { unioes: null }],
    ["unioes not a list", { unioes: "x" }],
    ["unioes object", { unioes: {} }],
    ["an item that is not an object", { unioes: ["41"] }],
    ["an item with no demandaId", { unioes: [{ em: "2026-11-21T10:00:00Z", gestorNome: "Maria" }] }],
    ["an item with demandaId as text", { unioes: [{ demandaId: "41", em: "2026-11-21T10:00:00Z", gestorNome: "Maria" }] }],
    ["an item with demandaId zero", { unioes: [{ demandaId: 0, em: "2026-11-21T10:00:00Z", gestorNome: "Maria" }] }],
    ["an item with a bad instant", { unioes: [{ demandaId: 41, em: "ontem", gestorNome: "Maria" }] }],
    ["an item with no instant", { unioes: [{ demandaId: 41, gestorNome: "Maria" }] }],
    ["an item with no manager name", { unioes: [{ demandaId: 41, em: "2026-11-21T10:00:00Z" }] }],
    ["an item with an empty manager name", { unioes: [{ demandaId: 41, em: "2026-11-21T10:00:00Z", gestorNome: "" }] }],
    ["an item with null protocol", { unioes: [{ demandaId: 41, numeroProtocolo: null, em: "2026-11-21T10:00:00Z", gestorNome: "Maria" }] }],
    ["an item with empty protocol", { unioes: [{ demandaId: 41, numeroProtocolo: "", em: "2026-11-21T10:00:00Z", gestorNome: "Maria" }] }],
    ["an item with a protocol too long", { unioes: [{ demandaId: 41, numeroProtocolo: "p".repeat(101), em: "2026-11-21T10:00:00Z", gestorNome: "Maria" }] }],
    ["a valid item next to a bad one", { unioes: [{ demandaId: 41, em: "2026-11-21T10:00:00Z", gestorNome: "Maria" }, { demandaId: 39, em: "x", gestorNome: "João" }] }],
  ])("a union list with %s is respostaInvalida", async (_caso, mudanca) => {
    expect(tipo(await montar(json({ ...DETALHE, ...mudanca })).leitura.demanda(42))).toBe("respostaInvalida");
  });

  it("refuses more unions than the list cap", async () => {
    const muitas = Array.from({ length: 10_001 }, () => ({ demandaId: 41, em: "2026-11-21T10:00:00Z", gestorNome: "Maria" }));

    expect(tipo(await montar(json({ ...DETALHE, unioes: muitas })).leitura.demanda(42))).toBe("respostaInvalida");
  });

  it("accepts a history reason of 1000 UTF-16 units and never logs it", async () => {
    const motivo = "m".repeat(1000);
    const evento = { status: "ABERTA", statusAnterior: "RESOLVIDA", em: "2026-11-20T10:00:00Z", motivo };
    const { leitura, eventos } = montar(json({ ...DETALHE, historico: [evento] }));

    const r = await leitura.demanda(42);

    expect(r.ok && r.valor.historico).toStrictEqual([evento]);
    expect(JSON.stringify(eventos)).not.toContain(motivo);
  });

  it.each([
    ["null statusAnterior", { statusAnterior: null }],
    ["unknown statusAnterior", { statusAnterior: "NOVA" }],
    ["statusAnterior not text", { statusAnterior: 1 }],
    ["null motivo", { motivo: null }],
    ["empty motivo", { motivo: "" }],
    ["motivo not text", { motivo: 3 }],
    ["motivo too long", { motivo: "m".repeat(1001) }],
  ])("a history entry with %s is respostaInvalida", async (_caso, mudanca) => {
    const evento = { status: "ABERTA", em: "2026-11-20T10:00:00Z", ...mudanca };
    const { leitura } = montar(json({ ...DETALHE, historico: [evento] }));

    expect(tipo(await leitura.demanda(42))).toBe("respostaInvalida");
  });

  it.each(["RESOLVIDA", "REJEITADA"])("carries the reopening transitions of a %s demanda", async (status) => {
    const corpo = {
      ...DETALHE,
      status,
      encerradoEm: "2026-11-22T10:00:00Z",
      transicoesPermitidas: ["ABERTA", "EM_ANDAMENTO"],
    };

    const r = await montar(json(corpo)).leitura.demanda(42);

    expect(r.ok && r.valor.transicoesPermitidas).toEqual(["ABERTA", "EM_ANDAMENTO"]);
    expect(r.ok && r.valor.encerradoEm).toBe("2026-11-22T10:00:00Z");
  });

  it("leaves out a transition it does not know", async () => {
    const r = await montar(json({ ...DETALHE, transicoesPermitidas: ["ARQUIVADA", "RESOLVIDA"] })).leitura.demanda(42);

    expect(r.ok && r.valor.transicoesPermitidas).toEqual(["RESOLVIDA"]);
  });

  it.each([
    ["another demanda", { id: 43 }],
    ["versao as string", { versao: "0" }],
    ["negative versao", { versao: -1 }],
    ["fractional versao", { versao: 1.5 }],
    ["unsafe versao", { versao: 2 ** 53 }],
    ["no versao", { versao: undefined }],
    ["negative radius", { raioAgrupamentoMetros: -1 }],
    ["no occurrence total", { totalOcorrencias: undefined }],
    ["transitions not a list", { transicoesPermitidas: "ABERTA" }],
    ["a transition that is not text", { transicoesPermitidas: [1] }],
    ["no history", { historico: undefined }],
    ["history with unknown status", { historico: [{ status: "NOVA", em: "2026-11-20T10:00:00Z" }] }],
    ["history with bad instant", { historico: [{ status: "ABERTA", em: "x" }] }],
    ["history with null name", { historico: [{ status: "ABERTA", em: "2026-11-20T10:00:00Z", gestorNome: null }] }],
  ])("a detail with %s is respostaInvalida", async (_caso, mudanca) => {
    expect(tipo(await montar(json({ ...DETALHE, ...mudanca })).leitura.demanda(42))).toBe("respostaInvalida");
  });

  it.each([0, -1, 1.5, Number.NaN, 2 ** 53])("refuses the id %d without a request", async (id) => {
    const { leitura, chamadas } = montar(json(DETALHE));

    expect(tipo(await leitura.demanda(id))).toBe("requisicaoInvalida");
    expect(chamadas).toHaveLength(0);
  });
});

describe("ocorrencias", () => {
  const pagina = (itens: unknown[], total = itens.length) => json({ itens, total });

  it("maps image ids to strings and passes the total", async () => {
    const r = await montar(pagina([OCORRENCIA], 37)).leitura.ocorrencias(42, PAG);

    expect(r).toStrictEqual({
      ok: true,
      valor: { itens: [{ ...OCORRENCIA, imagens: [{ id: "501" }, { id: "502" }] }], total: 37 },
    });
  });

  it("accepts an occurrence without origem, precisaoGps and revisadaPor, with no photos", async () => {
    const minima = {
      id: 102,
      criadoEm: "2026-11-20T10:00:00Z",
      descricao: "",
      distanciaMetros: 0,
      identificada: true,
      imagens: [],
    };

    const r = await montar(pagina([minima])).leitura.ocorrencias(42, PAG);

    expect(r).toStrictEqual({ ok: true, valor: { itens: [minima], total: 1 } });
  });

  it("reads an unknown origem as absent", async () => {
    const r = await montar(pagina([{ ...OCORRENCIA, origem: "IMPORTADA" }])).leitura.ocorrencias(42, PAG);

    expect(r.ok && r.valor.itens[0]).not.toHaveProperty("origem");
  });

  it("never passes unknown fields on (no author data)", async () => {
    const r = await montar(pagina([{ ...OCORRENCIA, usuarioId: "SENTINELA-AUTOR" }])).leitura.ocorrencias(42, PAG);

    expect(JSON.stringify(r)).not.toContain("SENTINELA-AUTOR");
  });

  it("asks the largest page of the detail screen in one request (requirement 9)", async () => {
    const itens = Array.from({ length: 100 }, (_, i) => ({ ...OCORRENCIA, id: i + 1 }));
    const { leitura, chamadas } = montar(pagina(itens, 250));

    const r = await leitura.ocorrencias(42, { pagina: 1, tamanho: 100 });

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/demandas/42/ocorrencias?pagina=1&tamanho=100`);
    expect(r.ok && r.valor.itens.map((o) => o.id)).toEqual(itens.map((o) => o.id));
    expect(r.ok && r.valor.total).toBe(250);
  });

  it("reads 100 fully escaped descriptions, above the client's default cap", async () => {
    const itens = Array.from({ length: 100 }, (_, i) => ({ ...OCORRENCIA, id: i + 1, descricao: "\u0001".repeat(2000) }));
    const resposta = pagina(itens);
    expect((await resposta.clone().arrayBuffer()).byteLength).toBeGreaterThan(1_048_576);

    expect(tipo(await montar(resposta).leitura.ocorrencias(42, { pagina: 1, tamanho: 100 }))).toBe("ok");
  });

  it("still caps the body", async () => {
    const corpo = JSON.stringify({ itens: [], total: 0, lixo: "x".repeat(LIMITE_CORPO_OCORRENCIAS_BYTES) });

    // Not cloned: cancelling one branch of a cloned body waits for the other.
    const { leitura } = montar(() => Promise.resolve(new Response(corpo)));

    expect(tipo(await leitura.ocorrencias(42, PAG))).toBe("respostaInvalida");
  });

  it("the other reads keep the default cap", async () => {
    const corpo = JSON.stringify({ ...DETALHE, lixo: "x".repeat(1_048_576) });

    const { leitura } = montar(() => Promise.resolve(new Response(corpo)));

    expect(tipo(await leitura.demanda(42))).toBe("respostaInvalida");
  });

  it.each([
    [0, PAG, "id"],
    [1.5, PAG, "id"],
    [42, { pagina: 0, tamanho: 10 }, "pagina"],
    [42, { pagina: 1, tamanho: 0 }, "tamanho"],
    [42, { pagina: 1, tamanho: 101 }, "tamanho"],
  ])("refuses demanda %d with %j without a request", async (id, paginacao, campo) => {
    const { leitura, chamadas } = montar(pagina([]));

    expect(await leitura.ocorrencias(id, paginacao)).toEqual({
      ok: false,
      falha: { tipo: "requisicaoInvalida", campos: [campo] },
    });
    expect(chamadas).toHaveLength(0);
  });

  it("has no offset limit (only the queue has one)", async () => {
    const { leitura, chamadas } = montar(pagina([], 3));

    expect(tipo(await leitura.ocorrencias(42, { pagina: 500, tamanho: 100 }))).toBe("ok");
    expect(chamadas).toHaveLength(1);
  });

  it.each([
    ["id as string", { id: "101" }],
    ["no description", { descricao: undefined }],
    ["description too long", { descricao: "x".repeat(4001) }],
    ["null precisaoGps", { precisaoGps: null }],
    ["negative distance", { distanciaMetros: -1 }],
    ["identificada as text", { identificada: "false" }],
    ["origem not text", { origem: 3 }],
    ["empty revisadaPor", { revisadaPor: "" }],
    ["imagens absent", { imagens: undefined }],
    ["image id as string", { imagens: [{ id: "501" }] }],
    ["image id as a path", { imagens: [{ id: "../x" }] }],
    ["image id zero", { imagens: [{ id: 0 }] }],
    ["bad instant", { criadoEm: "2026-13-45T99:00:00Z" }],
  ])("an occurrence with %s is respostaInvalida", async (_caso, mudanca) => {
    const { leitura } = montar(pagina([{ ...OCORRENCIA, ...mudanca }]));

    expect(tipo(await leitura.ocorrencias(42, PAG))).toBe("respostaInvalida");
  });

  it("more items than asked for, or no total, is respostaInvalida", async () => {
    const demais = montar(pagina([OCORRENCIA, OCORRENCIA]));
    expect(tipo(await demais.leitura.ocorrencias(42, { pagina: 1, tamanho: 1 }))).toBe("respostaInvalida");

    expect(tipo(await montar(json({ itens: [] })).leitura.ocorrencias(42, PAG))).toBe("respostaInvalida");
  });
});

describe("posicao of the detail", () => {
  it("reads the snapped position when present and ignores a bad pair", async () => {
    const com = await montar(json({ ...DETALHE, latitude: -30.0345, longitude: -51.2175 })).leitura.demanda(42);
    expect(com.ok && com.valor.posicao).toStrictEqual({ latitude: -30.0345, longitude: -51.2175 });

    const ruim = await montar(json({ ...DETALHE, latitude: 91, longitude: -51 })).leitura.demanda(42);
    expect(ruim.ok).toBe(true);
    expect(ruim.ok && "posicao" in ruim.valor).toBe(false);
  });
});

describe("mapa", () => {
  const ITEM = {
    id: 42,
    categoria: CATEGORIA,
    status: "ABERTA",
    relatos: 6,
    posicaoFila: 2,
    latitude: -30.0345,
    longitude: -51.2175,
    criadoEm: "2026-11-20T10:00:00.123Z",
  };

  it("asks the fixed route with the limit and the bearer, and maps the items", async () => {
    const { leitura, chamadas } = montar(json({ itens: [ITEM], truncado: false }));

    const r = await leitura.mapa();

    expect(chamadas).toHaveLength(1);
    const url = new URL(chamadas[0]?.url ?? "");
    expect(`${url.origin}${url.pathname}`).toBe(`${BASE}/gestor/demandas/mapa`);
    expect(url.searchParams.get("limite")).toBe("1000");
    expect(chamadas[0]?.init.method).toBe("GET");
    expect(r).toStrictEqual({
      ok: true,
      valor: {
        truncado: false,
        itens: [
          {
            id: 42,
            categoria: CATEGORIA,
            status: "ABERTA",
            relatos: 6,
            posicaoFila: 2,
            posicao: { latitude: -30.0345, longitude: -51.2175 },
            criadoEm: "2026-11-20T10:00:00.123Z",
          },
        ],
      },
    });
  });

  it("refuses a malformed answer as a whole", async () => {
    for (const corpo of [
      { itens: [{ ...ITEM, latitude: "x" }], truncado: false },
      { itens: [{ ...ITEM, posicaoFila: 0 }], truncado: false },
      { itens: [ITEM] },
      { itens: [{ ...ITEM, status: "OUTRO" }], truncado: true },
    ]) {
      expect(tipo(await montar(json(corpo)).leitura.mapa())).toBe("respostaInvalida");
    }
  });

  it("maps backend errors", async () => {
    expect(tipo(await montar(erro(401, "NAO_AUTENTICADO")).leitura.mapa())).toBe("naoAutenticado");
  });
});
