// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { criarClienteBackend, TIMEOUT_MUTACAO_MS, type EventoDeLog } from "@/server/api/client";

import type { CorrigirCategoria, SepararOcorrencia } from "./dominio";
import { criarOcorrenciaHttp, type OcorrenciaDoPainel } from "./ocorrencia-http";

const BASE = "https://api.exemplo.test";
const CHAVE_PAINEL = "CHAVE-SENTINELA-0123456789-abcdefghijkl";
const TOKEN = "TOKEN-SENTINELA-123";
const MENSAGEM_SERVIDOR = "MENSAGEM-SENTINELA-DO-SERVIDOR";
const DESCRICAO = "DESCRICAO-SENTINELA buraco na esquina";
const OCORRENCIA = 111222333;
const DEMANDA = 444555666;
const NOVA = 777888999;
const CATEGORIA = 246813579;
const VERSAO = 135792468;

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
  return { adaptador: criarOcorrenciaHttp(cliente, TOKEN), chamadas, eventos };
}

const SEPARAR: SepararOcorrencia = {
  ocorrenciaId: OCORRENCIA,
  demandaId: DEMANDA,
  versao: String(VERSAO),
};

const CORRIGIR: CorrigirCategoria = { ...SEPARAR, categoriaId: CATEGORIA };

function semDadosSensiveis(eventos: EventoDeLog[]): void {
  const texto = JSON.stringify(eventos);
  for (const segredo of [OCORRENCIA, DEMANDA, NOVA, CATEGORIA, VERSAO, "SENTINELA"]) {
    expect(texto).not.toContain(String(segredo));
  }
}

type Operacao = {
  nome: string;
  caminho: string;
  rota: string;
  corpo: string;
  sucesso: () => Response;
  chamar: (
    adaptador: OcorrenciaDoPainel,
    alteracao?: Partial<CorrigirCategoria>,
  ) => Promise<unknown>;
};

const OPERACOES: Operacao[] = [
  {
    nome: "separar",
    caminho: `/gestor/ocorrencias/${OCORRENCIA}/separar`,
    rota: "/gestor/ocorrencias/:id/separar",
    corpo: `{"demandaId":${DEMANDA},"versao":${VERSAO}}`,
    sucesso: () => json({ demandaNovaId: NOVA }, 201),
    chamar: (adaptador, alteracao) => adaptador.separar({ ...SEPARAR, ...alteracao }),
  },
  {
    nome: "corrigirCategoria",
    caminho: `/gestor/ocorrencias/${OCORRENCIA}/categoria`,
    rota: "/gestor/ocorrencias/:id/categoria",
    corpo: `{"demandaId":${DEMANDA},"categoriaId":${CATEGORIA},"versao":${VERSAO}}`,
    sucesso: () => json({ reavaliacao: true }),
    chamar: (adaptador, alteracao) => adaptador.corrigirCategoria({ ...CORRIGIR, ...alteracao }),
  },
];

const IDS_INVALIDOS = [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53];

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(OPERACOES)("$nome: request", (operacao) => {
  it("posts to the fixed route with bearer, exact body, redirect error and the mutation timeout", async () => {
    const espiao = vi.spyOn(AbortSignal, "timeout");
    const { adaptador, chamadas, eventos } = montar(operacao.sucesso());

    expect(await operacao.chamar(adaptador)).toMatchObject({ ok: true });

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.url).toBe(`${BASE}${operacao.caminho}`);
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
    expect(chamadas[0]?.init.body).toBe(operacao.corpo);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]?.rota).toBe(operacao.rota);
    semDadosSensiveis(eventos);
  });

  it("sends no field beyond the contract", async () => {
    const { adaptador, chamadas } = montar(operacao.sucesso());
    const extra = { descricao: DESCRICAO } as Partial<CorrigirCategoria>;

    await operacao.chamar(adaptador, extra);

    expect(chamadas[0]?.init.body).toBe(operacao.corpo);
  });

  it("sends versao zero as the integer 0", async () => {
    const { adaptador, chamadas } = montar(operacao.sucesso());

    await operacao.chamar(adaptador, { versao: "0" });

    expect(JSON.parse(String(chamadas[0]?.init.body))).toMatchObject({ versao: 0 });
  });

  async function recusa(alteracao: Partial<CorrigirCategoria>, campo: string): Promise<void> {
    const { adaptador, chamadas, eventos } = montar(operacao.sucesso());

    expect(await operacao.chamar(adaptador, alteracao)).toStrictEqual({
      ok: false,
      falha: { tipo: "requisicaoInvalida", campos: [campo] },
    });
    expect(chamadas).toHaveLength(0);
    expect(eventos).toHaveLength(0);
  }

  it.each(IDS_INVALIDOS)("refuses the ocorrenciaId %d without a request", async (ocorrenciaId) => {
    await recusa({ ocorrenciaId }, "id");
  });

  it.each(IDS_INVALIDOS)("refuses the demandaId %d without a request", async (demandaId) => {
    await recusa({ demandaId }, "demandaId");
  });

  it.each(["", " 1", "1 ", "01", "-1", "+1", "1.5", "1e3", "0x10", "abc", "9007199254740992"])(
    "refuses the versao %j without a request",
    async (versao) => {
      await recusa({ versao }, "versao");
    },
  );
});

describe("corrigirCategoria: categoriaId", () => {
  it.each([...IDS_INVALIDOS, 2_147_483_648])(
    "refuses %d without a request",
    async (categoriaId) => {
      const { adaptador, chamadas, eventos } = montar(json({ reavaliacao: true }));

      expect(await adaptador.corrigirCategoria({ ...CORRIGIR, categoriaId })).toStrictEqual({
        ok: false,
        falha: { tipo: "requisicaoInvalida", campos: ["categoriaId"] },
      });
      expect(chamadas).toHaveLength(0);
      expect(eventos).toHaveLength(0);
    },
  );

  it.each([1, 2_147_483_647])("sends the limit %d", async (categoriaId) => {
    const { adaptador, chamadas } = montar(json({ reavaliacao: true }));

    await adaptador.corrigirCategoria({ ...CORRIGIR, categoriaId });

    expect(JSON.parse(String(chamadas[0]?.init.body))).toMatchObject({ categoriaId });
  });
});

describe("separar: success body", () => {
  it.each([201, 200])("reads the new demanda from a %i, ignoring unknown fields", async (status) => {
    const { adaptador } = montar(json({ demandaNovaId: NOVA, extra: DESCRICAO }, status));

    expect(await adaptador.separar(SEPARAR)).toStrictEqual({
      ok: true,
      valor: { demandaNovaId: NOVA },
    });
  });

  it.each([
    ["the demanda that was sent", JSON.stringify({ demandaNovaId: DEMANDA })],
    ["no demandaNovaId", "{}"],
    ["a null id", JSON.stringify({ demandaNovaId: null })],
    ["a string id", JSON.stringify({ demandaNovaId: String(NOVA) })],
    ["a zero id", JSON.stringify({ demandaNovaId: 0 })],
    ["a fractional id", JSON.stringify({ demandaNovaId: 1.5 })],
    ["an unsafe id", '{"demandaNovaId":9007199254740992}'],
    ["a list", JSON.stringify([{ demandaNovaId: NOVA }])],
    ["null", "null"],
    ["not JSON", "<html>"],
    ["nothing", ""],
  ])("%s is respostaInvalida, with one request only", async (_caso, texto) => {
    const { adaptador, chamadas, eventos } = montar(new Response(texto, { status: 201 }));

    expect(await adaptador.separar(SEPARAR)).toStrictEqual({
      ok: false,
      falha: { tipo: "respostaInvalida" },
    });
    expect(chamadas).toHaveLength(1);
    semDadosSensiveis(eventos);
  });
});

describe("corrigirCategoria: success body", () => {
  it("reads reavaliacao false with the sent demanda", async () => {
    const { adaptador } = montar(json({ reavaliacao: false, demandaId: DEMANDA, extra: 1 }));

    expect(await adaptador.corrigirCategoria(CORRIGIR)).toStrictEqual({
      ok: true,
      valor: { reavaliacao: false, demandaId: DEMANDA },
    });
  });

  it.each([
    ["omitted", { reavaliacao: true }],
    ["the sent one", { reavaliacao: true, demandaId: DEMANDA }],
    ["another one", { reavaliacao: true, demandaId: NOVA }],
    ["null", { reavaliacao: true, demandaId: null }],
  ])("reads reavaliacao true and drops demandaId when it is %s", async (_caso, corpo) => {
    const { adaptador } = montar(json(corpo));

    expect(await adaptador.corrigirCategoria(CORRIGIR)).toStrictEqual({
      ok: true,
      valor: { reavaliacao: true },
    });
  });

  it.each([
    ["false for another demanda", 200, JSON.stringify({ reavaliacao: false, demandaId: NOVA })],
    ["false without demandaId", 200, JSON.stringify({ reavaliacao: false })],
    ["false with a null demandaId", 200, JSON.stringify({ reavaliacao: false, demandaId: null })],
    ["false with a string demandaId", 200, JSON.stringify({ reavaliacao: false, demandaId: String(DEMANDA) })],
    ["no reavaliacao", 200, JSON.stringify({ demandaId: DEMANDA })],
    ["a string reavaliacao", 200, JSON.stringify({ reavaliacao: "true" })],
    ["a numeric reavaliacao", 200, JSON.stringify({ reavaliacao: 0, demandaId: DEMANDA })],
    ["a null reavaliacao", 200, JSON.stringify({ reavaliacao: null })],
    ["a 201", 201, JSON.stringify({ reavaliacao: true })],
    ["a 202", 202, JSON.stringify({ reavaliacao: true })],
    ["null", 200, "null"],
    ["not JSON", 200, "<html>"],
    ["nothing", 200, ""],
  ])("%s is respostaInvalida, with one request only", async (_caso, status, texto) => {
    const { adaptador, chamadas, eventos } = montar(new Response(texto, { status }));

    expect(await adaptador.corrigirCategoria(CORRIGIR)).toStrictEqual({
      ok: false,
      falha: { tipo: "respostaInvalida" },
    });
    expect(chamadas).toHaveLength(1);
    semDadosSensiveis(eventos);
  });
});

describe.each(OPERACOES)("$nome: failures", (operacao) => {
  const campo = (nome: string) => [{ campo: nome, mensagem: MENSAGEM_SERVIDOR }];

  it.each([
    [400, "VALIDACAO_FALHOU", campo("categoriaId"), { tipo: "requisicaoInvalida", campos: ["categoriaId"] }],
    [400, "VALIDACAO_FALHOU", campo("demandaId"), { tipo: "requisicaoInvalida", campos: ["demandaId"] }],
    [400, "CORPO_ILEGIVEL", undefined, { tipo: "requisicaoInvalida", campos: [] }],
    [400, "PARAMETRO_INVALIDO", undefined, { tipo: "requisicaoInvalida", campos: [] }],
    [401, "NAO_AUTENTICADO", undefined, { tipo: "naoAutenticado" }],
    [403, "ACESSO_NEGADO", undefined, { tipo: "acessoNegado" }],
    [404, "RECURSO_NAO_ENCONTRADO", undefined, { tipo: "naoEncontrado" }],
    [409, "CONFLITO", undefined, { tipo: "conflito" }],
    [409, "DEMANDA_ENCERRADA", undefined, { tipo: "conflito", causa: "demandaEncerrada" }],
    [409, "OCORRENCIA_UNICA", undefined, { tipo: "conflito", causa: "ocorrenciaUnica" }],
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
      { metodo: "POST", rota: operacao.rota, duracaoMs: 0, status, internalCode },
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
    expect(eventos).toStrictEqual([{ metodo: "POST", rota: operacao.rota, duracaoMs: 0 }]);
    semDadosSensiveis(eventos);
  });
});
