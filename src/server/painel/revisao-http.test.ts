// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import {
  criarClienteBackend,
  LIMITE_CORPO_BYTES,
  TIMEOUT_LEITURA_MS,
  TIMEOUT_MUTACAO_MS,
  type EventoDeLog,
} from "@/server/api/client";

import type { DecisaoRevisao } from "./dominio";
import { criarRevisaoHttp, LIMITE_CORPO_REVISAO_BYTES } from "./revisao-http";

const BASE = "https://api.exemplo.test";
const CHAVE_PAINEL = "CHAVE-SENTINELA-0123456789-abcdefghijkl";
const TOKEN = "TOKEN-SENTINELA-123";
const MENSAGEM_SERVIDOR = "MENSAGEM-SENTINELA-DO-SERVIDOR";
const CODIGO = "CODIGO-SENTINELA";
const DESCRICAO = "DESCRICAO-SENTINELA na calçada";
const ID = 987654;
const DEMANDA = 456789;

type Chamada = { url: string; init: RequestInit };

function json(corpo: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json", ...extra },
  });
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
  return { adaptador: criarRevisaoHttp(cliente, TOKEN), chamadas, eventos };
}

function semDadosSensiveis(eventos: EventoDeLog[]): void {
  const texto = JSON.stringify(eventos);
  for (const segredo of [String(ID), String(DEMANDA), "SENTINELA"]) {
    expect(texto).not.toContain(segredo);
  }
}

const CATEGORIA = { id: 1, codigo: "BURACO", nome: "Buraco" };

const ITEM = {
  ocorrenciaId: ID,
  codigoRastreio: CODIGO,
  categoria: CATEGORIA,
  criadoEm: "2026-11-20T10:00:00.123Z",
  candidatas: 0,
};

const OCORRENCIA = {
  id: ID,
  codigoRastreio: CODIGO,
  categoria: CATEGORIA,
  criadoEm: "2026-11-20T10:00:00Z",
  descricao: DESCRICAO,
  precisaoGps: 12.5,
  identificada: true,
  imagens: [{ id: 11 }, { id: 12 }],
};

const RESUMO = {
  id: DEMANDA,
  categoria: CATEGORIA,
  status: "ABERTA",
  relatos: 2,
  criadoEm: "2026-11-10T10:00:00Z",
  atualizadoEm: "2026-11-11T10:00:00Z",
  versao: 4,
};

const CANDIDATA = {
  demanda: RESUMO,
  scoreLocalizacao: 0.9,
  scoreImagem: 0.5,
  scoreDescricao: 0.25,
  scoreFinal: 0.75,
  distanciaMetros: 14.2,
  raioMetros: 50,
  imagens: [{ id: 21 }],
};

const DETALHE = { ocorrencia: OCORRENCIA, rodada: 3, candidatas: [CANDIDATA] };

const comCandidata = (mudanca: Record<string, unknown>) => ({
  ...DETALHE,
  candidatas: [{ ...CANDIDATA, ...mudanca }],
});
const comOcorrencia = (mudanca: Record<string, unknown>) => ({
  ...DETALHE,
  ocorrencia: { ...OCORRENCIA, ...mudanca },
});
const candidatasDistintas = (quantas: number) =>
  Array.from({ length: quantas }, (_, i) => ({
    ...CANDIDATA,
    demanda: { ...RESUMO, id: i + 1 },
  }));

const ASSOCIAR: DecisaoRevisao = {
  decisao: "ASSOCIAR",
  ocorrenciaId: ID,
  demandaId: DEMANDA,
  rodada: 3,
};
const NOVA: DecisaoRevisao = { decisao: "NOVA_DEMANDA", ocorrenciaId: ID, rodada: 3 };
const REPROCESSAR: DecisaoRevisao = { decisao: "REPROCESSAR", ocorrenciaId: ID, rodada: 3 };

const CABECALHOS_LEITURA = {
  Accept: "application/json",
  Authorization: `Bearer ${TOKEN}`,
  // The client adds the key on every /gestor/** call; the IP comes from the request scope.
  "X-Repara-Painel-Chave": CHAVE_PAINEL,
};

describe("revisoes: request", () => {
  it("gets the fixed route with paging, bearer, redirect error and the read timeout", async () => {
    const espiao = vi.spyOn(AbortSignal, "timeout");
    const { adaptador, chamadas, eventos } = montar(json({ itens: [ITEM], total: 1 }));

    await adaptador.revisoes({ pagina: 2, tamanho: 50 });

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/revisoes?pagina=2&tamanho=50`);
    expect(chamadas[0]?.init.method).toBe("GET");
    expect(chamadas[0]?.init.redirect).toBe("error");
    expect(chamadas[0]?.init.cache).toBe("no-store");
    expect(chamadas[0]?.init.body).toBeUndefined();
    expect(chamadas[0]?.init.headers).toEqual(CABECALHOS_LEITURA);
    expect(espiao).toHaveBeenCalledWith(TIMEOUT_LEITURA_MS);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]?.rota).toBe("/gestor/revisoes");
    semDadosSensiveis(eventos);
    espiao.mockRestore();
  });

  it.each([
    [1, 1],
    [1, 100],
    [101, 100],
    [10_001, 1],
  ])("accepts page %i of size %i", async (pagina, tamanho) => {
    const { adaptador, chamadas } = montar(json({ itens: [], total: 0 }));

    expect((await adaptador.revisoes({ pagina, tamanho })).ok).toBe(true);
    expect(chamadas).toHaveLength(1);
  });

  it.each([
    [0, 50, "pagina"],
    [-1, 50, "pagina"],
    [1.5, 50, "pagina"],
    [Number.NaN, 50, "pagina"],
    [2 ** 53, 50, "pagina"],
    [1, 0, "tamanho"],
    [1, 101, "tamanho"],
    [1, 1.5, "tamanho"],
    [1, Number.NaN, "tamanho"],
    [102, 100, "pagina"],
    [10_002, 1, "pagina"],
  ])("refuses page %d of size %d (%s) without a request", async (pagina, tamanho, campo) => {
    const { adaptador, chamadas, eventos } = montar(json({ itens: [], total: 0 }));

    expect(await adaptador.revisoes({ pagina, tamanho })).toEqual({
      ok: false,
      falha: { tipo: "requisicaoInvalida", campos: [campo] },
    });
    expect(chamadas).toHaveLength(0);
    expect(eventos).toHaveLength(0);
  });
});

describe("revisoes: success body", () => {
  const ler = (corpo: unknown, tamanho = 2) =>
    montar(json(corpo)).adaptador.revisoes({ pagina: 1, tamanho });

  it("reads the items without the tracking code or unknown fields", async () => {
    const r = await ler({
      itens: [{ ...ITEM, descricao: DESCRICAO }, { ...ITEM, ocorrenciaId: 2, candidatas: 7 }],
      total: 9,
      extra: "x",
    });

    expect(r).toStrictEqual({
      ok: true,
      valor: {
        itens: [
          { ocorrenciaId: ID, categoria: CATEGORIA, criadoEm: ITEM.criadoEm, candidatas: 0 },
          { ocorrenciaId: 2, categoria: CATEGORIA, criadoEm: ITEM.criadoEm, candidatas: 7 },
        ],
        total: 9,
      },
    });
    expect(JSON.stringify(r)).not.toContain("SENTINELA");
  });

  it("does not require the tracking code", async () => {
    const r = await ler({ itens: [{ ...ITEM, codigoRastreio: undefined }], total: 1 });

    expect(r.ok).toBe(true);
  });

  it.each([
    ["not an object", []],
    ["no itens", { total: 0 }],
    ["no total", { itens: [] }],
    ["a negative total", { itens: [], total: -1 }],
    ["more items than asked", { itens: [ITEM, ITEM, ITEM], total: 3 }],
    ["a null item", { itens: [null], total: 1 }],
    ["a string id", { itens: [{ ...ITEM, ocorrenciaId: "5" }], total: 1 }],
    ["a zero id", { itens: [{ ...ITEM, ocorrenciaId: 0 }], total: 1 }],
    ["no category", { itens: [{ ...ITEM, categoria: undefined }], total: 1 }],
    ["a bad instant", { itens: [{ ...ITEM, criadoEm: "ontem" }], total: 1 }],
    ["candidates as a list", { itens: [{ ...ITEM, candidatas: [] }], total: 1 }],
    ["negative candidates", { itens: [{ ...ITEM, candidatas: -1 }], total: 1 }],
  ])("%s is respostaInvalida", async (_caso, corpo) => {
    expect(await ler(corpo)).toEqual({ ok: false, falha: { tipo: "respostaInvalida" } });
  });
});

describe("revisao: request", () => {
  it("gets the occurrence route with a template for logs", async () => {
    const { adaptador, chamadas, eventos } = montar(json(DETALHE));

    await adaptador.revisao(ID);

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/revisoes/${ID}`);
    expect(chamadas[0]?.init.method).toBe("GET");
    expect(chamadas[0]?.init.redirect).toBe("error");
    expect(chamadas[0]?.init.cache).toBe("no-store");
    expect(chamadas[0]?.init.headers).toEqual(CABECALHOS_LEITURA);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]?.rota).toBe("/gestor/revisoes/:ocorrenciaId");
    semDadosSensiveis(eventos);
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
    "refuses the id %d without a request",
    async (id) => {
      const { adaptador, chamadas, eventos } = montar(json(DETALHE));

      expect(await adaptador.revisao(id)).toEqual({
        ok: false,
        falha: { tipo: "requisicaoInvalida", campos: ["id"] },
      });
      expect(chamadas).toHaveLength(0);
      expect(eventos).toHaveLength(0);
    },
  );

  it("reads a body above the default cap and up to its own", async () => {
    const corpo = JSON.stringify(DETALHE).padEnd(LIMITE_CORPO_REVISAO_BYTES - 100, " ");
    expect(corpo.length).toBeGreaterThan(LIMITE_CORPO_BYTES);

    const r = await montar(new Response(corpo)).adaptador.revisao(ID);

    expect(r.ok).toBe(true);
  });

  it("refuses a body above 2 MiB", async () => {
    expect(LIMITE_CORPO_REVISAO_BYTES).toBe(2 * 1_048_576);
    const corpo = JSON.stringify(DETALHE).padEnd(LIMITE_CORPO_REVISAO_BYTES + 1, " ");

    // A fresh response, not a clone: cancelling one branch of a cloned body never settles.
    const { adaptador, eventos } = montar(() => Promise.resolve(new Response(corpo)));

    expect(await adaptador.revisao(ID)).toEqual({
      ok: false,
      falha: { tipo: "respostaInvalida" },
    });
    semDadosSensiveis(eventos);
  });
});

describe("revisao: success body", () => {
  const ler = (corpo: unknown) => montar(json(corpo)).adaptador.revisao(ID);

  it("maps the occurrence's approximate address (V17) and drops a bad or orphan one", async () => {
    const comEndereco = await ler({
      ...DETALHE,
      ocorrencia: { ...OCORRENCIA, endereco: " Rua Sepé ", bairro: "Centro" },
    });
    expect(comEndereco.ok && comEndereco.valor.ocorrencia.endereco).toBe("Rua Sepé");
    expect(comEndereco.ok && comEndereco.valor.ocorrencia.bairro).toBe("Centro");

    const soBairro = await ler({ ...DETALHE, ocorrencia: { ...OCORRENCIA, bairro: "Centro" } });
    expect(soBairro.ok).toBe(true);
    expect(soBairro.ok && soBairro.valor.ocorrencia).not.toHaveProperty("bairro");

    const ruim = await ler({ ...DETALHE, ocorrencia: { ...OCORRENCIA, endereco: "x".repeat(161) } });
    expect(ruim.ok).toBe(true);
    expect(ruim.ok && ruim.valor.ocorrencia).not.toHaveProperty("endereco");
  });

  it("maps the occurrence and candidates, dropping versao and unknown fields", async () => {
    const r = await ler({
      ...DETALHE,
      ocorrencia: {
        ...OCORRENCIA,
        distanciaMetros: 3,
        origem: "MANUAL",
        revisadaPor: "x",
      },
    });

    expect(r).toStrictEqual({
      ok: true,
      valor: {
        ocorrencia: { ...OCORRENCIA, imagens: [{ id: "11" }, { id: "12" }] },
        rodada: 3,
        candidatas: [
          {
            demanda: {
              id: DEMANDA,
              categoria: CATEGORIA,
              status: "ABERTA",
              relatos: 2,
              criadoEm: RESUMO.criadoEm,
            },
            scoreLocalizacao: 0.9,
            scoreImagem: 0.5,
            scoreDescricao: 0.25,
            scoreFinal: 0.75,
            distanciaMetros: 14.2,
            raioMetros: 50,
            imagens: [{ id: "21" }],
          },
        ],
      },
    });
  });

  it("omits the absent optionals", async () => {
    const r = await ler({
      ...comCandidata({ scoreImagem: undefined, scoreDescricao: undefined }),
      ocorrencia: { ...OCORRENCIA, precisaoGps: undefined },
    });

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.valor.ocorrencia).not.toHaveProperty("precisaoGps");
    expect(r.valor.candidatas[0]).not.toHaveProperty("scoreImagem");
    expect(r.valor.candidatas[0]).not.toHaveProperty("scoreDescricao");
    expect(r.valor.candidatas[0]).not.toHaveProperty("descricao");
  });

  it("maps the candidate's original report text as sent", async () => {
    const r = await ler(comCandidata({ descricao: "Buraco perto da escola" }));

    expect(r.ok && r.valor.candidatas[0].descricao).toBe("Buraco perto da escola");
  });

  it("keeps the backend order of the candidates", async () => {
    const candidatas = [
      { ...CANDIDATA, demanda: { ...RESUMO, id: 9 }, scoreFinal: 0.1 },
      { ...CANDIDATA, demanda: { ...RESUMO, id: 3 }, scoreFinal: 0.8 },
    ];

    const r = await ler({ ...DETALHE, candidatas });

    expect(r.ok && r.valor.candidatas.map((c) => c.demanda.id)).toEqual([9, 3]);
  });

  it.each([
    ["no candidates", { ...DETALHE, candidatas: [] }],
    ["rodada 1", { ...DETALHE, rodada: 1 }],
    ["rodada 32767", { ...DETALHE, rodada: 32_767 }],
    ["1000 candidates", { ...DETALHE, candidatas: candidatasDistintas(1000) }],
    ["a 64 unit code", comOcorrencia({ codigoRastreio: "C".repeat(64) })],
    ["a 4000 unit description", comOcorrencia({ descricao: "d".repeat(4000) })],
    ["an empty description", comOcorrencia({ descricao: "" })],
    ["six candidate images", comCandidata({ imagens: [1, 2, 3, 4, 5, 6].map((id) => ({ id })) })],
    ["scores outside 0..1", comCandidata({ scoreFinal: -0.5, scoreLocalizacao: 1.5 })],
  ])("accepts %s", async (_caso, corpo) => {
    expect((await ler(corpo)).ok).toBe(true);
  });

  it.each([
    ["not an object", []],
    ["no occurrence", { ...DETALHE, ocorrencia: undefined }],
    ["another occurrence", comOcorrencia({ id: ID + 1 })],
    ["a string occurrence id", comOcorrencia({ id: String(ID) })],
    ["no rodada", { ...DETALHE, rodada: undefined }],
    ["rodada 0", { ...DETALHE, rodada: 0 }],
    ["rodada 32768", { ...DETALHE, rodada: 32_768 }],
    ["rodada 1.5", { ...DETALHE, rodada: 1.5 }],
    ["a string rodada", { ...DETALHE, rodada: "3" }],
    ["no tracking code", comOcorrencia({ codigoRastreio: undefined })],
    ["an empty tracking code", comOcorrencia({ codigoRastreio: "" })],
    ["a long tracking code", comOcorrencia({ codigoRastreio: "C".repeat(65) })],
    ["no category", comOcorrencia({ categoria: undefined })],
    ["a bad instant", comOcorrencia({ criadoEm: "2026-11-20" })],
    ["no description", comOcorrencia({ descricao: undefined })],
    ["a long description", comOcorrencia({ descricao: "d".repeat(4001) })],
    ["a null precision", comOcorrencia({ precisaoGps: null })],
    ["a negative precision", comOcorrencia({ precisaoGps: -1 })],
    ["identificada as text", comOcorrencia({ identificada: "true" })],
    ["no images", comOcorrencia({ imagens: undefined })],
    ["a string image id", comOcorrencia({ imagens: [{ id: "11" }] })],
    ["too many occurrence images", comOcorrencia({ imagens: Array(51).fill({ id: 1 }) })],
    ["no candidates list", { ...DETALHE, candidatas: undefined }],
    ["candidates as a count", { ...DETALHE, candidatas: 1 }],
    ["1001 candidates", { ...DETALHE, candidatas: candidatasDistintas(1001) }],
    ["a duplicate demanda", { ...DETALHE, candidatas: [CANDIDATA, CANDIDATA] }],
    ["a null candidate", { ...DETALHE, candidatas: [null] }],
    ["no demanda", comCandidata({ demanda: undefined })],
    ["an unknown demanda status", comCandidata({ demanda: { ...RESUMO, status: "OUTRO" } })],
    ["no scoreLocalizacao", comCandidata({ scoreLocalizacao: undefined })],
    ["no scoreFinal", comCandidata({ scoreFinal: undefined })],
    ["a text score", comCandidata({ scoreFinal: "0.5" })],
    ["a null image score", comCandidata({ scoreImagem: null })],
    ["a text description score", comCandidata({ scoreDescricao: "x" })],
    ["a null candidate description", comCandidata({ descricao: null })],
    ["a numeric candidate description", comCandidata({ descricao: 1 })],
    ["a candidate description above 4000", comCandidata({ descricao: "x".repeat(4001) })],
    ["no distance", comCandidata({ distanciaMetros: undefined })],
    ["a negative distance", comCandidata({ distanciaMetros: -1 })],
    ["no radius", comCandidata({ raioMetros: undefined })],
    ["a negative radius", comCandidata({ raioMetros: -1 })],
    ["no candidate images", comCandidata({ imagens: undefined })],
    ["seven candidate images", comCandidata({ imagens: Array(7).fill({ id: 1 }) })],
    ["a zero image id", comCandidata({ imagens: [{ id: 0 }] })],
  ])("%s is respostaInvalida", async (_caso, corpo) => {
    const { adaptador, chamadas, eventos } = montar(json(corpo));

    expect(await adaptador.revisao(ID)).toEqual({
      ok: false,
      falha: { tipo: "respostaInvalida" },
    });
    expect(chamadas).toHaveLength(1);
    semDadosSensiveis(eventos);
  });

  it.each(["scoreFinal", "distanciaMetros"])("a non-finite %s is respostaInvalida", async (campo) => {
    // `1e999` parses as `Infinity`; `JSON.stringify` cannot write it.
    const texto = JSON.stringify(comCandidata({ [campo]: "TROCAR" })).replace('"TROCAR"', "1e999");

    expect(await montar(new Response(texto)).adaptador.revisao(ID)).toEqual({
      ok: false,
      falha: { tipo: "respostaInvalida" },
    });
  });
});

describe("decidirRevisao: request", () => {
  it.each([
    [ASSOCIAR, `{"decisao":"ASSOCIAR","rodada":3,"demandaId":${DEMANDA}}`],
    [NOVA, '{"decisao":"NOVA_DEMANDA","rodada":3}'],
    [REPROCESSAR, '{"decisao":"REPROCESSAR","rodada":3}'],
  ])("posts the exact body: %j", async (pedido, corpo) => {
    const espiao = vi.spyOn(AbortSignal, "timeout");
    const { adaptador, chamadas, eventos } = montar(json({ demandaId: DEMANDA }));

    await adaptador.decidirRevisao(pedido);

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/revisoes/${ID}`);
    expect(chamadas[0]?.init.method).toBe("POST");
    expect(chamadas[0]?.init.redirect).toBe("error");
    expect(chamadas[0]?.init.cache).toBe("no-store");
    expect(chamadas[0]?.init.headers).toEqual({
      ...CABECALHOS_LEITURA,
      "Content-Type": "application/json",
    });
    expect(chamadas[0]?.init.body).toBe(corpo);
    expect(espiao).toHaveBeenCalledWith(TIMEOUT_MUTACAO_MS);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]?.rota).toBe("/gestor/revisoes/:ocorrenciaId");
    semDadosSensiveis(eventos);
    espiao.mockRestore();
  });

  it.each([NOVA, REPROCESSAR])(
    "never sends demandaId or other fields outside the association: %j",
    async (pedido) => {
      const { adaptador, chamadas } = montar(json({ demandaId: DEMANDA }));
      const comExtra: DecisaoRevisao & { demandaId: number; extra: string } = {
        ...pedido,
        demandaId: DEMANDA,
        extra: "x",
      };

      await adaptador.decidirRevisao(comExtra);

      expect(chamadas[0]?.init.body).toBe(`{"decisao":"${pedido.decisao}","rodada":3}`);
    },
  );

  it.each([
    ...[ASSOCIAR, NOVA, REPROCESSAR].flatMap((pedido) => [
      ...[0, -1, 1.5, Number.NaN, 2 ** 53].map(
        (ocorrenciaId) => [{ ...pedido, ocorrenciaId }, "ocorrenciaId"] as const,
      ),
      ...[0, -1, 1.5, Number.NaN, 32_768].map(
        (rodada) => [{ ...pedido, rodada }, "rodada"] as const,
      ),
    ]),
    ...[0, -1, 1.5, Number.NaN, 2 ** 53].map(
      (demandaId) => [{ ...ASSOCIAR, demandaId } as DecisaoRevisao, "demandaId"] as const,
    ),
  ])("refuses %j on %s without a request", async (pedido, campo) => {
    const { adaptador, chamadas, eventos } = montar(json({ demandaId: DEMANDA }));

    expect(await adaptador.decidirRevisao(pedido)).toEqual({
      ok: false,
      falha: { tipo: "requisicaoInvalida", campos: [campo] },
    });
    expect(chamadas).toHaveLength(0);
    expect(eventos).toHaveLength(0);
  });

  it.each([1, 32_767])("accepts rodada %i", async (rodada) => {
    const { adaptador, chamadas } = montar(json({ demandaId: DEMANDA }));

    expect((await adaptador.decidirRevisao({ ...NOVA, rodada })).ok).toBe(true);
    expect(chamadas).toHaveLength(1);
  });
});

describe("decidirRevisao: success", () => {
  it.each([ASSOCIAR, NOVA])("reads the demanda id of a 200: %j", async (pedido) => {
    const r = await montar(json({ demandaId: DEMANDA, extra: "x" })).adaptador.decidirRevisao(
      pedido,
    );

    expect(r).toStrictEqual({
      ok: true,
      valor: { decisao: pedido.decisao, demandaId: DEMANDA },
    });
  });

  it("accepts any demanda id for a new demanda", async () => {
    const r = await montar(json({ demandaId: 5 })).adaptador.decidirRevisao(NOVA);

    expect(r).toStrictEqual({ ok: true, valor: { decisao: "NOVA_DEMANDA", demandaId: 5 } });
  });

  it("refuses a demanda other than the chosen one on an association", async () => {
    const { adaptador, chamadas, eventos } = montar(json({ demandaId: DEMANDA + 1 }));

    expect(await adaptador.decidirRevisao(ASSOCIAR)).toEqual({
      ok: false,
      falha: { tipo: "respostaInvalida" },
    });
    expect(chamadas).toHaveLength(1);
    semDadosSensiveis(eventos);
  });

  it.each(
    [ASSOCIAR, NOVA].flatMap((pedido) => [
      [pedido, 200, ""],
      [pedido, 200, "{}"],
      [pedido, 200, "null"],
      [pedido, 200, "<html>"],
      [pedido, 200, `{"demandaId":"${DEMANDA}"}`],
      [pedido, 200, '{"demandaId":0}'],
      [pedido, 201, `{"demandaId":${DEMANDA}}`],
      [pedido, 202, ""],
    ] as const),
  )("%j answered %i %j is respostaInvalida", async (pedido, status, texto) => {
    const { adaptador, chamadas, eventos } = montar(
      new Response(texto === "" ? null : texto, { status }),
    );

    expect(await adaptador.decidirRevisao(pedido)).toEqual({
      ok: false,
      falha: { tipo: "respostaInvalida" },
    });
    expect(chamadas).toHaveLength(1);
    semDadosSensiveis(eventos);
  });

  it.each([
    [202, null],
    [200, ""],
    [204, null],
    [202, "<html>"],
  ])("reprocessing accepts %i with body %j without parsing it", async (status, corpo) => {
    const { adaptador, chamadas, eventos } = montar(new Response(corpo, { status }));

    expect(await adaptador.decidirRevisao(REPROCESSAR)).toStrictEqual({
      ok: true,
      valor: { decisao: "REPROCESSAR" },
    });
    expect(chamadas).toHaveLength(1);
    semDadosSensiveis(eventos);
  });
});

describe("failures", () => {
  const campo = (nome: string) => [{ campo: nome, mensagem: MENSAGEM_SERVIDOR }];
  const erro = (status: number, internalCode: string, response?: unknown) =>
    json(
      { statusCode: status, message: MENSAGEM_SERVIDOR, internalCode, response },
      status,
      status === 429 ? { "Retry-After": "9" } : {},
    );

  const CASOS = [
    [400, "VALIDACAO_FALHOU", campo("demandaId"), { tipo: "requisicaoInvalida", campos: ["demandaId"] }],
    [400, "CORPO_ILEGIVEL", undefined, { tipo: "requisicaoInvalida", campos: [] }],
    [401, "NAO_AUTENTICADO", undefined, { tipo: "naoAutenticado" }],
    [403, "ACESSO_NEGADO", undefined, { tipo: "acessoNegado" }],
    [404, "RECURSO_NAO_ENCONTRADO", undefined, { tipo: "naoEncontrado" }],
    [409, "CONFLITO", undefined, { tipo: "conflito" }],
    [
      409,
      "DEMANDA_ENCERRADA",
      undefined,
      { tipo: "requisicaoInvalida", campos: ["demandaId"], causa: "demandaEncerrada" },
    ],
    [429, "LIMITE_EXCEDIDO", undefined, { tipo: "limiteExcedido", segundos: 9 }],
    [500, "ERRO_INTERNO", undefined, { tipo: "servidor" }],
    [503, "SERVICO_INDISPONIVEL", undefined, { tipo: "servicoIndisponivel" }],
  ] as const;

  it.each(
    [ASSOCIAR, NOVA, REPROCESSAR].flatMap((pedido) =>
      CASOS.map((caso) => [pedido.decisao, ...caso, pedido] as const),
    ),
  )(
    "decision %s: %i %s is mapped, sent once and without server text",
    async (_decisao, status, internalCode, response, falha, pedido) => {
      const { adaptador, chamadas, eventos } = montar(erro(status, internalCode, response));

      expect(await adaptador.decidirRevisao(pedido)).toStrictEqual({ ok: false, falha });
      expect(chamadas).toHaveLength(1);
      expect(eventos).toHaveLength(1);
      expect(eventos[0]).toMatchObject({
        rota: "/gestor/revisoes/:ocorrenciaId",
        status,
        internalCode,
      });
      semDadosSensiveis(eventos);
    },
  );

  const LEITURAS = [
    [
      "revisoes",
      "/gestor/revisoes",
      (a: ReturnType<typeof montar>["adaptador"]) => a.revisoes({ pagina: 1, tamanho: 10 }),
    ],
    [
      "revisao",
      "/gestor/revisoes/:ocorrenciaId",
      (a: ReturnType<typeof montar>["adaptador"]) => a.revisao(ID),
    ],
  ] as const;

  it.each(LEITURAS)("%s passes failures through, once", async (_nome, rota, chamar) => {
    for (const [status, internalCode, falha] of [
      [401, "NAO_AUTENTICADO", { tipo: "naoAutenticado" }],
      [404, "RECURSO_NAO_ENCONTRADO", { tipo: "naoEncontrado" }],
      [429, "LIMITE_EXCEDIDO", { tipo: "limiteExcedido", segundos: 9 }],
      [503, "SERVICO_INDISPONIVEL", { tipo: "servicoIndisponivel" }],
    ] as const) {
      const { adaptador, chamadas, eventos } = montar(erro(status, internalCode));

      expect(await chamar(adaptador)).toStrictEqual({ ok: false, falha });
      expect(chamadas).toHaveLength(1);
      expect(eventos).toHaveLength(1);
      expect(eventos[0]).toMatchObject({ rota, status, internalCode });
      semDadosSensiveis(eventos);
    }
  });

  const OPERACOES = [
    ...LEITURAS.map(([nome, , chamar]) => [nome, chamar] as const),
    ...[ASSOCIAR, NOVA, REPROCESSAR].map(
      (pedido) =>
        [
          pedido.decisao,
          (a: ReturnType<typeof montar>["adaptador"]) => a.decidirRevisao(pedido),
        ] as const,
    ),
  ];

  it.each(OPERACOES)("%s is not retried after a network failure or timeout", async (_n, chamar) => {
    for (const [tipo, causa] of [
      ["semConexao", new TypeError("falhou")],
      ["tempoEsgotado", new DOMException("tempo", "TimeoutError")],
    ] as const) {
      const { adaptador, chamadas, eventos } = montar(() => Promise.reject(causa));

      expect(await chamar(adaptador)).toEqual({ ok: false, falha: { tipo } });
      expect(chamadas).toHaveLength(1);
      semDadosSensiveis(eventos);
    }
  });
});
