// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  criarClienteBackend,
  TIMEOUT_LEITURA_MS,
  TIMEOUT_MUTACAO_MS,
  type EventoDeLog,
} from "@/server/api/client";

import type { UnirDemandas } from "./dominio";
import { criarUniaoHttp, type UniaoDoPainel } from "./uniao-http";

const BASE = "https://api.exemplo.test";
const CHAVE_PAINEL = "CHAVE-SENTINELA-0123456789-abcdefghijkl";
const TOKEN = "TOKEN-SENTINELA-123";
const MENSAGEM_SERVIDOR = "MENSAGEM-SENTINELA-DO-SERVIDOR";
const BUSCA = "BUSCA-SENTINELA 2026/1";
const PROTOCOLO = "PROTOCOLO-SENTINELA-9";
const NOME = "NOME-SENTINELA Maria";
const DEMANDA = 444555666;
const ORIGEM = 111222333;
const VERSAO = 135792468;
const VERSAO_ORIGEM = 246813579;

const ROTA_CANDIDATAS = "/gestor/demandas/:id/candidatas-uniao";
const ROTA_UNIR = "/gestor/demandas/:id/unir";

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
    // Fixed clock: durations can never look like one of the ids above.
    agora: () => 0,
  });
  return { adaptador: criarUniaoHttp(cliente, TOKEN), chamadas, eventos };
}

const CATEGORIA = { id: 3, codigo: "BURACO", nome: "Buraco" };

const RESUMO = {
  id: ORIGEM,
  categoria: CATEGORIA,
  status: "ABERTA",
  relatos: 2,
  criadoEm: "2026-11-01T10:00:00.000Z",
  atualizadoEm: "2026-11-02T10:00:00.000Z",
};

function candidata(demanda: Record<string, unknown> = {}, resto: Record<string, unknown> = {}) {
  return {
    demanda: { ...RESUMO, versao: VERSAO_ORIGEM, ...demanda },
    distanciaMetros: 12.5,
    ...resto,
  };
}

const DETALHE = {
  ...RESUMO,
  id: DEMANDA,
  numeroProtocolo: PROTOCOLO,
  versao: VERSAO + 1,
  raioAgrupamentoMetros: 30,
  totalOcorrencias: 5,
  transicoesPermitidas: ["EM_ANDAMENTO"],
  historico: [],
  unioes: [{ demandaId: ORIGEM, em: "2026-11-27T10:00:00.000Z", gestorNome: NOME }],
};

const PEDIDO: UnirDemandas = {
  demandaId: DEMANDA,
  origemId: ORIGEM,
  versao: String(VERSAO),
  versaoOrigem: String(VERSAO_ORIGEM),
};

function semDadosSensiveis(eventos: EventoDeLog[]): void {
  const texto = JSON.stringify(eventos);
  for (const segredo of [DEMANDA, ORIGEM, VERSAO, VERSAO_ORIGEM, "SENTINELA"]) {
    expect(texto).not.toContain(String(segredo));
  }
}

const IDS_INVALIDOS = [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53];
const VERSOES_INVALIDAS = [
  "",
  " 1",
  "1 ",
  "01",
  "-1",
  "+1",
  "1.5",
  "1e3",
  "0x10",
  "abc",
  "9007199254740992",
];

afterEach(() => {
  vi.restoreAllMocks();
});

describe("candidatasUniao: request", () => {
  it("gets the fixed route with bearer, no query, redirect error and the read timeout", async () => {
    const espiao = vi.spyOn(AbortSignal, "timeout");
    const { adaptador, chamadas, eventos } = montar(json([]));

    expect(await adaptador.candidatasUniao(DEMANDA)).toStrictEqual({ ok: true, valor: [] });

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/demandas/${DEMANDA}/candidatas-uniao`);
    expect(chamadas[0]?.init.method).toBe("GET");
    expect(chamadas[0]?.init.redirect).toBe("error");
    expect(chamadas[0]?.init.cache).toBe("no-store");
    expect(chamadas[0]?.init.body).toBeUndefined();
    expect(chamadas[0]?.init.signal).toBeInstanceOf(AbortSignal);
    expect(espiao).toHaveBeenCalledWith(TIMEOUT_LEITURA_MS);
    expect(chamadas[0]?.init.headers).toEqual({
      Accept: "application/json",
      Authorization: `Bearer ${TOKEN}`,
      "X-Repara-Painel-Chave": CHAVE_PAINEL,
    });
    expect(eventos).toStrictEqual([
      { metodo: "GET", rota: ROTA_CANDIDATAS, duracaoMs: 0, status: 200 },
    ]);
  });

  it.each(["", "   ", "\t\n", " "])("sends no q for the blank search %j", async (q) => {
    const { adaptador, chamadas } = montar(json([]));

    await adaptador.candidatasUniao(DEMANDA, q);

    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/demandas/${DEMANDA}/candidatas-uniao`);
  });

  it("encodes q as the only query parameter and keeps it out of the log", async () => {
    const q = "BUSCA-SENTINELA a&b=c #1/2";
    const { adaptador, chamadas, eventos } = montar(json([]));

    await adaptador.candidatasUniao(DEMANDA, q);

    const url = new URL(chamadas[0]?.url ?? "");
    expect(url.pathname).toBe(`/gestor/demandas/${DEMANDA}/candidatas-uniao`);
    expect([...url.searchParams]).toStrictEqual([["q", q]]);
    expect(url.hash).toBe("");
    expect(eventos[0]?.rota).toBe(ROTA_CANDIDATAS);
    semDadosSensiveis(eventos);
  });

  // README requirement 13: hostile text stays inside the one encoded parameter.
  it.each([
    ["' OR 1=1 --", "q=%27+OR+1%3D1+--"],
    ["%", "q=%25"],
    ["a&b=c", "q=a%26b%3Dc"],
    ["../x", "q=..%2Fx"],
  ])("sends the search %j as the exact encoded URL", async (q, consulta) => {
    const { adaptador, chamadas } = montar(json([]));

    await adaptador.candidatasUniao(DEMANDA, q);

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.url).toBe(
      `${BASE}/gestor/demandas/${DEMANDA}/candidatas-uniao?${consulta}`,
    );
  });

  it.each([
    "RPR-7K2M-Q9XT",
    "7K2MQ9XT",
    "meu codigo rpr 7k2m q9xt obrigado",
    // Only a code once cleaning drops the line separator between its halves.
    "ver 7K2M\u2028Q9XT hoje",
    // Only a code in the raw text: cleaning drops the line break and glues it to a word.
    "7K2MQ9XT\nabc",
  ])("refuses the search %j, which carries a tracking code, without a request", async (q) => {
    const { adaptador, chamadas, eventos } = montar(json([]));

    expect(await adaptador.candidatasUniao(DEMANDA, q)).toStrictEqual({
      ok: false,
      falha: { tipo: "requisicaoInvalida", campos: ["busca"] },
    });
    expect(chamadas).toHaveLength(0);
    expect(eventos).toHaveLength(0);
  });

  it("drops from q what the backend refuses", async () => {
    const { adaptador, chamadas } = montar(json([]));

    await adaptador.candidatasUniao(DEMANDA, " 20​26‮/1\u0007 ");

    const url = new URL(chamadas[0]?.url ?? "");
    expect(url.searchParams.get("q")).toBe("2026/1");
  });

  it.each(["\u200B", " \u202E\u2066 ", "\u0007", "\uE000", "\ud800"])(
    "refuses the search %j, which cleaning empties, without a request",
    async (q) => {
      const { adaptador, chamadas, eventos } = montar(json([]));

      expect(await adaptador.candidatasUniao(DEMANDA, q)).toStrictEqual({
        ok: false,
        falha: { tipo: "requisicaoInvalida", campos: ["busca"] },
      });
      expect(chamadas).toHaveLength(0);
      expect(eventos).toHaveLength(0);
    },
  );

  it.each(IDS_INVALIDOS)("refuses the id %d without a request", async (id) => {
    const { adaptador, chamadas, eventos } = montar(json([]));

    expect(await adaptador.candidatasUniao(id, BUSCA)).toStrictEqual({
      ok: false,
      falha: { tipo: "requisicaoInvalida", campos: ["id"] },
    });
    expect(chamadas).toHaveLength(0);
    expect(eventos).toHaveLength(0);
  });
});

describe("candidatasUniao: success body", () => {
  it("maps each item, keeps the order, turns versao into a string and drops unknown fields", async () => {
    const outra = candidata(
      { id: 7, status: "EM_ANDAMENTO", numeroProtocolo: PROTOCOLO, versao: 0, extra: 1 },
      { distanciaMetros: 0, extra: NOME },
    );
    const { adaptador, eventos } = montar(json([candidata(), outra]));

    expect(await adaptador.candidatasUniao(DEMANDA)).toStrictEqual({
      ok: true,
      valor: [
        {
          demanda: {
            id: ORIGEM,
            categoria: CATEGORIA,
            status: "ABERTA",
            relatos: 2,
            criadoEm: RESUMO.criadoEm,
          },
          versao: String(VERSAO_ORIGEM),
          distanciaMetros: 12.5,
        },
        {
          demanda: {
            id: 7,
            categoria: CATEGORIA,
            status: "EM_ANDAMENTO",
            relatos: 2,
            criadoEm: RESUMO.criadoEm,
            numeroProtocolo: PROTOCOLO,
          },
          versao: "0",
          distanciaMetros: 0,
        },
      ],
    });
    semDadosSensiveis(eventos);
  });

  it("accepts 20 items", async () => {
    const itens = Array.from({ length: 20 }, (_, i) => candidata({ id: i + 1 }));
    const { adaptador } = montar(json(itens));

    const resultado = await adaptador.candidatasUniao(DEMANDA);

    expect(resultado.ok && resultado.valor).toHaveLength(20);
  });

  const texto = (corpo: unknown) => JSON.stringify(corpo);

  it.each([
    ["21 items", texto(Array.from({ length: 21 }, (_, i) => candidata({ id: i + 1 })))],
    ["an object instead of a list", texto({ itens: [] })],
    ["null", "null"],
    ["not JSON", "<html>"],
    ["nothing", ""],
    ["a null item", texto([null])],
    ["an item without demanda", texto([{ distanciaMetros: 1 }])],
    ["a null demanda", texto([{ demanda: null, distanciaMetros: 1 }])],
    ["one bad item among good ones", texto([candidata(), {}])],
    ["a bad summary id", texto([candidata({ id: 0 })])],
    ["an unknown status", texto([candidata({ status: "OUTRA" })])],
    ["no categoria", texto([candidata({ categoria: undefined })])],
    ["an empty protocol", texto([candidata({ numeroProtocolo: "" })])],
    ["no versao", texto([candidata({ versao: undefined })])],
    ["a string versao", texto([candidata({ versao: "1" })])],
    ["a negative versao", texto([candidata({ versao: -1 })])],
    ["a fractional versao", texto([candidata({ versao: 1.5 })])],
    ["a versao outside demanda", texto([{ demanda: RESUMO, versao: 1, distanciaMetros: 1 }])],
    ["no distance", texto([candidata({}, { distanciaMetros: undefined })])],
    ["a negative distance", texto([candidata({}, { distanciaMetros: -1 })])],
    ["a string distance", texto([candidata({}, { distanciaMetros: "1" })])],
  ])("%s is respostaInvalida, with one request only", async (_caso, corpo) => {
    const { adaptador, chamadas, eventos } = montar(new Response(corpo, { status: 200 }));

    expect(await adaptador.candidatasUniao(DEMANDA)).toStrictEqual({
      ok: false,
      falha: { tipo: "respostaInvalida" },
    });
    expect(chamadas).toHaveLength(1);
    semDadosSensiveis(eventos);
  });
});

describe("unir: request", () => {
  const CORPO = `{"origemId":${ORIGEM},"versao":${VERSAO},"versaoOrigem":${VERSAO_ORIGEM}}`;

  it("posts to the fixed route with bearer, exact body, redirect error and the mutation timeout", async () => {
    const espiao = vi.spyOn(AbortSignal, "timeout");
    const { adaptador, chamadas, eventos } = montar(json(DETALHE));

    await adaptador.unir(PEDIDO);

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/demandas/${DEMANDA}/unir`);
    expect(chamadas[0]?.init.method).toBe("POST");
    expect(chamadas[0]?.init.redirect).toBe("error");
    expect(chamadas[0]?.init.cache).toBe("no-store");
    expect(chamadas[0]?.init.signal).toBeInstanceOf(AbortSignal);
    expect(espiao).toHaveBeenCalledWith(TIMEOUT_MUTACAO_MS);
    expect(chamadas[0]?.init.headers).toEqual({
      Accept: "application/json",
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      "X-Repara-Painel-Chave": CHAVE_PAINEL,
    });
    expect(chamadas[0]?.init.body).toBe(CORPO);
    expect(eventos).toStrictEqual([{ metodo: "POST", rota: ROTA_UNIR, duracaoMs: 0, status: 200 }]);
    semDadosSensiveis(eventos);
  });

  it("sends no field beyond the contract", async () => {
    const { adaptador, chamadas } = montar(json(DETALHE));
    const comExtra = { ...PEDIDO, busca: BUSCA, confirmacao: "sim" } as UnirDemandas;

    await adaptador.unir(comExtra);

    expect(chamadas[0]?.init.body).toBe(CORPO);
  });

  it("sends versions zero as the integer 0", async () => {
    const { adaptador, chamadas } = montar(json(DETALHE));

    await adaptador.unir({ ...PEDIDO, versao: "0", versaoOrigem: "0" });

    expect(chamadas[0]?.init.body).toBe(`{"origemId":${ORIGEM},"versao":0,"versaoOrigem":0}`);
  });

  async function recusa(alteracao: Partial<UnirDemandas>, campo: string): Promise<void> {
    const { adaptador, chamadas, eventos } = montar(json(DETALHE));

    expect(await adaptador.unir({ ...PEDIDO, ...alteracao })).toStrictEqual({
      ok: false,
      falha: { tipo: "requisicaoInvalida", campos: [campo] },
    });
    expect(chamadas).toHaveLength(0);
    expect(eventos).toHaveLength(0);
  }

  it.each(IDS_INVALIDOS)("refuses the demandaId %d without a request", async (demandaId) => {
    await recusa({ demandaId }, "id");
  });

  it.each([...IDS_INVALIDOS, DEMANDA])(
    "refuses the origemId %d without a request",
    async (origemId) => {
      await recusa({ origemId }, "origemId");
    },
  );

  it.each(VERSOES_INVALIDAS)("refuses the versao %j without a request", async (versao) => {
    await recusa({ versao }, "versao");
  });

  it.each(VERSOES_INVALIDAS)(
    "refuses the versaoOrigem %j without a request",
    async (versaoOrigem) => {
      await recusa({ versaoOrigem }, "versaoOrigem");
    },
  );
});

describe("unir: success body", () => {
  it("returns the survivor's detail with its unions", async () => {
    const { adaptador } = montar(json({ ...DETALHE, extra: 1 }));

    expect(await adaptador.unir(PEDIDO)).toStrictEqual({
      ok: true,
      valor: {
        id: DEMANDA,
        categoria: CATEGORIA,
        status: "ABERTA",
        relatos: 2,
        criadoEm: RESUMO.criadoEm,
        numeroProtocolo: PROTOCOLO,
        raioAgrupamentoMetros: 30,
        historico: [],
        transicoesPermitidas: ["EM_ANDAMENTO"],
        unioes: DETALHE.unioes,
        versao: String(VERSAO + 1),
        totalOcorrencias: 5,
      },
    });
  });

  it.each([
    ["the absorbed demanda", JSON.stringify({ ...DETALHE, id: ORIGEM })],
    ["a detail without unioes", JSON.stringify({ ...DETALHE, unioes: undefined })],
    ["a summary only", JSON.stringify(RESUMO)],
    ["null", "null"],
    ["not JSON", "<html>"],
    ["nothing", ""],
  ])("%s is respostaInvalida, with one request only", async (_caso, texto) => {
    const { adaptador, chamadas, eventos } = montar(new Response(texto, { status: 200 }));

    expect(await adaptador.unir(PEDIDO)).toStrictEqual({
      ok: false,
      falha: { tipo: "respostaInvalida" },
    });
    expect(chamadas).toHaveLength(1);
    semDadosSensiveis(eventos);
  });
});

type Operacao = {
  nome: string;
  metodo: "GET" | "POST";
  rota: string;
  chamar: (adaptador: UniaoDoPainel) => Promise<unknown>;
};

const OPERACOES: Operacao[] = [
  {
    nome: "candidatasUniao",
    metodo: "GET",
    rota: ROTA_CANDIDATAS,
    chamar: (adaptador) => adaptador.candidatasUniao(DEMANDA, BUSCA),
  },
  {
    nome: "unir",
    metodo: "POST",
    rota: ROTA_UNIR,
    chamar: (adaptador) => adaptador.unir(PEDIDO),
  },
];

describe.each(OPERACOES)("$nome: failures", (operacao) => {
  const campo = (nome: string) => [{ campo: nome, mensagem: MENSAGEM_SERVIDOR }];

  it.each([
    [400, "VALIDACAO_FALHOU", campo("id"), { tipo: "requisicaoInvalida", campos: ["id"] }],
    [400, "VALIDACAO_FALHOU", campo("origemId"), { tipo: "requisicaoInvalida", campos: ["origemId"] }],
    [400, "CORPO_ILEGIVEL", undefined, { tipo: "requisicaoInvalida", campos: [] }],
    [401, "NAO_AUTENTICADO", undefined, { tipo: "naoAutenticado" }],
    [403, "ACESSO_NEGADO", undefined, { tipo: "acessoNegado" }],
    [404, "RECURSO_NAO_ENCONTRADO", undefined, { tipo: "naoEncontrado" }],
    [409, "CONFLITO", undefined, { tipo: "conflito" }],
    [409, "DEMANDA_ENCERRADA", undefined, { tipo: "conflito", causa: "demandaEncerrada" }],
    [413, "CORPO_MUITO_GRANDE", undefined, { tipo: "requisicaoInvalida", campos: [] }],
    [415, "TIPO_MIDIA_NAO_SUPORTADO", undefined, { tipo: "requisicaoInvalida", campos: [] }],
    [429, "LIMITE_EXCEDIDO", undefined, { tipo: "limiteExcedido", segundos: 9 }],
    [500, "ERRO_INTERNO", undefined, { tipo: "servidor" }],
    [503, "SERVICO_INDISPONIVEL", undefined, { tipo: "servicoIndisponivel" }],
  ])("%i %s is mapped, sent once and without server text", async (status, internalCode, response, falha) => {
    const { adaptador, chamadas, eventos } = montar(
      json(
        { statusCode: status, message: MENSAGEM_SERVIDOR, internalCode, response },
        status,
        status === 429 ? { "Retry-After": "9" } : {},
      ),
    );

    expect(await operacao.chamar(adaptador)).toStrictEqual({ ok: false, falha });
    expect(chamadas).toHaveLength(1);
    expect(eventos).toStrictEqual([
      { metodo: operacao.metodo, rota: operacao.rota, duracaoMs: 0, status, internalCode },
    ]);
    semDadosSensiveis(eventos);
  });

  it.each([
    ["semConexao", () => new TypeError("falhou")],
    ["tempoEsgotado", () => new DOMException("tempo", "TimeoutError")],
  ])("%s is not retried", async (tipo, causa) => {
    const { adaptador, chamadas, eventos } = montar(() => Promise.reject(causa()));

    expect(await operacao.chamar(adaptador)).toStrictEqual({ ok: false, falha: { tipo } });
    expect(chamadas).toHaveLength(1);
    expect(eventos).toStrictEqual([{ metodo: operacao.metodo, rota: operacao.rota, duracaoMs: 0 }]);
    semDadosSensiveis(eventos);
  });
});

describe("a backend refusal of q", () => {
  const recusaDeQ = () =>
    json(
      {
        statusCode: 400,
        message: MENSAGEM_SERVIDOR,
        internalCode: "VALIDACAO_FALHOU",
        response: [{ campo: "q", mensagem: MENSAGEM_SERVIDOR }],
      },
      400,
    );

  it("is reported as busca by the candidates read", async () => {
    const { adaptador, chamadas, eventos } = montar(recusaDeQ());

    expect(await adaptador.candidatasUniao(DEMANDA, BUSCA)).toStrictEqual({
      ok: false,
      falha: { tipo: "requisicaoInvalida", campos: ["busca"] },
    });
    expect(chamadas).toHaveLength(1);
    semDadosSensiveis(eventos);
  });
});
