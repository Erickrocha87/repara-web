// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { criarClienteBackend, TIMEOUT_MUTACAO_MS, type EventoDeLog } from "@/server/api/client";

import type { AlterarSituacao } from "./dominio";
import { criarSituacaoHttp } from "./situacao-http";

const BASE = "https://api.exemplo.test";
const CHAVE_PAINEL = "CHAVE-SENTINELA-0123456789-abcdefghijkl";
const TOKEN = "TOKEN-SENTINELA-123";
const MENSAGEM_SERVIDOR = "MENSAGEM-SENTINELA-DO-SERVIDOR";
const PROTOCOLO = "PROTOCOLO-SENTINELA/2026";
const MOTIVO = "MOTIVO-SENTINELA serviço refeito";
const ID = 987654;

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
  return { adaptador: criarSituacaoHttp(cliente, TOKEN), chamadas, eventos };
}

const DETALHE = {
  id: ID,
  categoria: { id: 1, codigo: "BURACO", nome: "Buraco" },
  status: "EM_ANDAMENTO",
  relatos: 3,
  criadoEm: "2026-11-20T10:00:00Z",
  atualizadoEm: "2026-11-26T10:00:00Z",
  numeroProtocolo: PROTOCOLO,
  versao: 8,
  raioAgrupamentoMetros: 50,
  totalOcorrencias: 3,
  transicoesPermitidas: ["RESOLVIDA", "REJEITADA"],
  historico: [
    {
      status: "EM_ANDAMENTO",
      statusAnterior: "RESOLVIDA",
      em: "2026-11-26T10:00:00Z",
      gestorNome: "Maria Silva",
      motivo: MOTIVO,
    },
  ],
  unioes: [],
};

const PEDIDO: AlterarSituacao = {
  demandaId: ID,
  status: "EM_ANDAMENTO",
  versao: "7",
  numeroProtocolo: PROTOCOLO,
  motivo: MOTIVO,
};

function semDadosSensiveis(eventos: EventoDeLog[]): void {
  const texto = JSON.stringify(eventos);
  for (const segredo of [String(ID), PROTOCOLO, MOTIVO, "SENTINELA"]) {
    expect(texto).not.toContain(segredo);
  }
}

describe("alterarSituacao: request", () => {
  it("posts to the fixed route with bearer, exact body, redirect error and the mutation timeout", async () => {
    const espiao = vi.spyOn(AbortSignal, "timeout");
    const { adaptador, chamadas, eventos } = montar(json(DETALHE));

    const r = await adaptador.alterarSituacao(PEDIDO);

    expect(r.ok).toBe(true);
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/demandas/${ID}/situacao`);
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
    expect(chamadas[0]?.init.body).toBe(
      JSON.stringify({ status: "EM_ANDAMENTO", versao: 7, numeroProtocolo: PROTOCOLO, motivo: MOTIVO }),
    );
    expect(eventos).toHaveLength(1);
    expect(eventos[0]?.rota).toBe("/gestor/demandas/:id/situacao");
    semDadosSensiveis(eventos);
    espiao.mockRestore();
  });

  it("omits the absent optionals", async () => {
    const { adaptador, chamadas } = montar(json(DETALHE));

    await adaptador.alterarSituacao({ demandaId: ID, status: "RESOLVIDA", versao: "0" });

    expect(chamadas[0]?.init.body).toBe('{"status":"RESOLVIDA","versao":0}');
  });

  it.each([
    [{ numeroProtocolo: "A-1" }, '{"status":"ABERTA","versao":1,"numeroProtocolo":"A-1"}'],
    [{ motivo: "voltou" }, '{"status":"ABERTA","versao":1,"motivo":"voltou"}'],
  ])("sends only the optional that is present: %j", async (opcional, corpo) => {
    const { adaptador, chamadas } = montar(json(DETALHE));

    await adaptador.alterarSituacao({ demandaId: ID, status: "ABERTA", versao: "1", ...opcional });

    expect(chamadas[0]?.init.body).toBe(corpo);
  });

  it("sends no field beyond the contract", async () => {
    const { adaptador, chamadas } = montar(json(DETALHE));
    const comExtra = { demandaId: ID, status: "ABERTA", versao: "1", extra: "x" } as AlterarSituacao;

    await adaptador.alterarSituacao(comExtra);

    expect(chamadas[0]?.init.body).toBe('{"status":"ABERTA","versao":1}');
  });

  it("sends the largest reason and protocol as raw UTF-8 under the 4096 byte cap", async () => {
    const { adaptador, chamadas } = montar(json(DETALHE));
    const motivo = "\u{1f600}".repeat(500);
    const numeroProtocolo = "\u{1f600}".repeat(50);

    await adaptador.alterarSituacao({ ...PEDIDO, motivo, numeroProtocolo });

    const corpo = String(chamadas[0]?.init.body);
    expect(corpo).toContain(motivo);
    expect(new TextEncoder().encode(corpo).byteLength).toBeLessThanOrEqual(4096);
  });

  it("accepts the largest safe versao", async () => {
    const { adaptador, chamadas } = montar(json(DETALHE));

    await adaptador.alterarSituacao({ demandaId: ID, status: "ABERTA", versao: "9007199254740991" });

    expect(chamadas[0]?.init.body).toBe('{"status":"ABERTA","versao":9007199254740991}');
  });

  it.each(["", " ", " 1", "1 ", "01", "00", "-1", "+1", "1.0", "1.5", "1e3", "0x10", "abc", "9007199254740992"])(
    "refuses the versao %j without a request",
    async (versao) => {
      const { adaptador, chamadas, eventos } = montar(json(DETALHE));

      expect(await adaptador.alterarSituacao({ ...PEDIDO, versao })).toEqual({
        ok: false,
        falha: { tipo: "requisicaoInvalida", campos: ["versao"] },
      });
      expect(chamadas).toHaveLength(0);
      expect(eventos).toHaveLength(0);
    },
  );

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53])(
    "refuses the id %d without a request",
    async (demandaId) => {
      const { adaptador, chamadas, eventos } = montar(json(DETALHE));

      expect(await adaptador.alterarSituacao({ ...PEDIDO, demandaId })).toEqual({
        ok: false,
        falha: { tipo: "requisicaoInvalida", campos: ["id"] },
      });
      expect(chamadas).toHaveLength(0);
      expect(eventos).toHaveLength(0);
    },
  );
});

describe("alterarSituacao: success body", () => {
  it("is read as the demanda detail, with the history reason", async () => {
    const r = await montar(json(DETALHE)).adaptador.alterarSituacao(PEDIDO);

    expect(r).toStrictEqual({
      ok: true,
      valor: {
        id: ID,
        categoria: DETALHE.categoria,
        status: "EM_ANDAMENTO",
        relatos: 3,
        criadoEm: DETALHE.criadoEm,
        numeroProtocolo: PROTOCOLO,
        raioAgrupamentoMetros: 50,
        historico: DETALHE.historico,
        unioes: [],
        transicoesPermitidas: ["RESOLVIDA", "REJEITADA"],
        versao: "8",
        totalOcorrencias: 3,
      },
    });
  });

  it.each([
    ["another demanda", JSON.stringify({ ...DETALHE, id: ID + 1 })],
    ["no versao", JSON.stringify({ ...DETALHE, versao: undefined })],
    ["a bad history reason", JSON.stringify({ ...DETALHE, historico: [{ ...DETALHE.historico[0], motivo: null }] })],
    ["an empty object", "{}"],
    ["null", "null"],
    ["not JSON", "<html>"],
    ["nothing", ""],
  ])("%s is respostaInvalida, with one request only", async (_caso, texto) => {
    const { adaptador, chamadas, eventos } = montar(new Response(texto, { status: 200 }));

    expect(await adaptador.alterarSituacao(PEDIDO)).toEqual({
      ok: false,
      falha: { tipo: "respostaInvalida" },
    });
    expect(chamadas).toHaveLength(1);
    semDadosSensiveis(eventos);
  });
});

describe("alterarSituacao: failures", () => {
  const campo = (nome: string) => [{ campo: nome, mensagem: MENSAGEM_SERVIDOR }];

  it.each([
    [400, "VALIDACAO_FALHOU", campo("motivo"), { tipo: "requisicaoInvalida", campos: ["motivo"] }],
    [400, "CORPO_ILEGIVEL", undefined, { tipo: "requisicaoInvalida", campos: [] }],
    [400, "PARAMETRO_INVALIDO", undefined, { tipo: "requisicaoInvalida", campos: [] }],
    [401, "NAO_AUTENTICADO", undefined, { tipo: "naoAutenticado" }],
    [403, "ACESSO_NEGADO", undefined, { tipo: "acessoNegado" }],
    [404, "RECURSO_NAO_ENCONTRADO", undefined, { tipo: "naoEncontrado" }],
    [409, "CONFLITO", undefined, { tipo: "conflito" }],
    [409, "CONFLITO", campo("numeroProtocolo"), { tipo: "conflito", causa: "protocoloEmUso" }],
    [409, "PROTOCOLO_DEFINIDO", undefined, { tipo: "conflito", causa: "protocoloDefinido" }],
    [413, "CORPO_MUITO_GRANDE", undefined, { tipo: "requisicaoInvalida", campos: [] }],
    [415, "TIPO_MIDIA_NAO_SUPORTADO", undefined, { tipo: "requisicaoInvalida", campos: [] }],
    [422, "TRANSICAO_INVALIDA", undefined, { tipo: "requisicaoInvalida", campos: [], causa: "transicaoInvalida" }],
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

    const r = await adaptador.alterarSituacao(PEDIDO);

    expect(r).toStrictEqual({ ok: false, falha });
    expect(chamadas).toHaveLength(1);
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ rota: "/gestor/demandas/:id/situacao", status, internalCode });
    semDadosSensiveis(eventos);
  });

  it.each([
    ["semConexao", () => new TypeError("falhou")],
    ["tempoEsgotado", () => new DOMException("tempo", "TimeoutError")],
  ])("%s is not retried", async (tipo, causa) => {
    const { adaptador, chamadas, eventos } = montar(() => Promise.reject(causa()));

    expect(await adaptador.alterarSituacao(PEDIDO)).toEqual({ ok: false, falha: { tipo } });
    expect(chamadas).toHaveLength(1);
    semDadosSensiveis(eventos);
  });
});
