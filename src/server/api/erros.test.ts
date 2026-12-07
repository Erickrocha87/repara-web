// @vitest-environment node
import { describe, expect, it } from "vitest";

import { lerEnvelope, lerRetryAfter, mapearErro } from "./erros";
import { mensagemDaFalha, type PainelFailure } from "./falhas";

function mapear(
  status: number,
  corpo: unknown,
  retryAfter: string | null = null,
): PainelFailure {
  return mapearErro(status, lerEnvelope(corpo), retryAfter);
}

describe("mapearErro por internalCode", () => {
  const tabela: ReadonlyArray<[string, number, PainelFailure["tipo"]]> = [
    ["NAO_AUTENTICADO", 401, "naoAutenticado"],
    ["ACESSO_NEGADO", 403, "acessoNegado"],
    ["TOKEN_GOOGLE_INVALIDO", 401, "tokenGoogleInvalido"],
    ["CREDENCIAIS_INVALIDAS", 401, "credenciaisInvalidas"],
    ["CONVITE_INVALIDO", 410, "conviteInvalido"],
    ["LOGIN_SENHA_INDISPONIVEL", 503, "servicoIndisponivel"],
    ["GESTOR_NAO_AUTORIZADO", 403, "gestorNaoAutorizado"],
    ["LOGIN_GOOGLE_INDISPONIVEL", 503, "servicoIndisponivel"],
    ["RECURSO_NAO_ENCONTRADO", 404, "naoEncontrado"],
    ["CONFLITO", 409, "conflito"],
    ["VALIDACAO_FALHOU", 400, "requisicaoInvalida"],
    ["CORPO_ILEGIVEL", 400, "requisicaoInvalida"],
    ["PARAMETRO_AUSENTE", 400, "requisicaoInvalida"],
    ["PARAMETRO_INVALIDO", 400, "requisicaoInvalida"],
    ["REQUISICAO_INVALIDA", 400, "requisicaoInvalida"],
    ["TIPO_MIDIA_NAO_ACEITO", 406, "requisicaoInvalida"],
    ["TIPO_MIDIA_NAO_SUPORTADO", 415, "requisicaoInvalida"],
    ["CORPO_MUITO_GRANDE", 413, "requisicaoInvalida"],
    ["LIMITE_EXCEDIDO", 429, "limiteExcedido"],
    ["SERVICO_INDISPONIVEL", 503, "servicoIndisponivel"],
    ["ERRO_INTERNO", 500, "servidor"],
  ];

  it.each(tabela)("%s (%i) vira %s", (internalCode, status, tipo) => {
    expect(mapear(status, { statusCode: status, internalCode }).tipo).toBe(tipo);
  });

  it("um 410 sem envelope tambem e link invalido", () => {
    expect(mapear(410, null).tipo).toBe("conviteInvalido");
  });

  it("o internalCode vence o status quando divergem", () => {
    expect(mapear(500, { internalCode: "CONFLITO" }).tipo).toBe("conflito");
  });

  it("coleta so os nomes dos campos de VALIDACAO_FALHOU", () => {
    const falha = mapear(400, {
      internalCode: "VALIDACAO_FALHOU",
      response: [
        { campo: "numeroProtocolo", mensagem: "texto do validador" },
        { campo: "limite", mensagem: "outro" },
      ],
    });
    expect(falha).toEqual({
      tipo: "requisicaoInvalida",
      campos: ["numeroProtocolo", "limite"],
    });
  });

  it("descarta campos mal formados ou suspeitos", () => {
    const falha = mapear(400, {
      internalCode: "VALIDACAO_FALHOU",
      response: [
        { campo: "<script>alert(1)</script>" },
        { campo: 42 },
        "texto",
        null,
        { campo: "ok" },
      ],
    });
    expect(falha).toEqual({ tipo: "requisicaoInvalida", campos: ["ok"] });
  });
});

describe("mapearErro com causa especifica", () => {
  const tabela: ReadonlyArray<[string, number, PainelFailure]> = [
    [
      "PROTOCOLO_DEFINIDO",
      409,
      { tipo: "conflito", causa: "protocoloDefinido" },
    ],
    [
      "DEMANDA_ENCERRADA",
      409,
      { tipo: "conflito", causa: "demandaEncerrada" },
    ],
    [
      "OCORRENCIA_UNICA",
      409,
      { tipo: "conflito", causa: "ocorrenciaUnica" },
    ],
    [
      "TRANSICAO_INVALIDA",
      422,
      { tipo: "requisicaoInvalida", campos: [], causa: "transicaoInvalida" },
    ],
  ];

  it.each(tabela)("%s (%i) leva a causa", (internalCode, status, esperado) => {
    expect(mapear(status, { statusCode: status, internalCode })).toStrictEqual(
      esperado,
    );
  });

  it("CONFLITO no campo numeroProtocolo vira protocoloEmUso, sem o texto do servidor", () => {
    const falha = mapear(409, {
      internalCode: "CONFLITO",
      message: "texto do servidor",
      response: [{ campo: "numeroProtocolo", mensagem: "texto do validador" }],
    });
    expect(falha).toStrictEqual({ tipo: "conflito", causa: "protocoloEmUso" });
  });

  it.each([
    ["sem response", undefined],
    ["com response vazio", []],
    ["com outro campo", [{ campo: "versao" }]],
  ])("CONFLITO %s continua um conflito simples", (_caso, response) => {
    expect(
      mapear(409, { internalCode: "CONFLITO", response }),
    ).toStrictEqual({ tipo: "conflito" });
  });

  it("codigo desconhecido com numeroProtocolo nao ganha causa", () => {
    expect(
      mapear(409, {
        internalCode: "CODIGO_NOVO",
        response: [{ campo: "numeroProtocolo" }],
      }),
    ).toStrictEqual({ tipo: "conflito" });
  });

  it("422 com codigo desconhecido nao ganha causa", () => {
    expect(mapear(422, { internalCode: "CODIGO_NOVO" })).toStrictEqual({
      tipo: "requisicaoInvalida",
      campos: [],
    });
  });
});

describe("mapearErro por status (sem envelope ou codigo desconhecido)", () => {
  const tabela: ReadonlyArray<[number, PainelFailure["tipo"]]> = [
    [400, "requisicaoInvalida"],
    [401, "naoAutenticado"],
    [403, "acessoNegado"],
    [404, "naoEncontrado"],
    [409, "conflito"],
    [413, "requisicaoInvalida"],
    [415, "requisicaoInvalida"],
    [422, "requisicaoInvalida"],
    [406, "desconhecida"],
    [429, "limiteExcedido"],
    [500, "servidor"],
    [502, "servidor"],
    [503, "servidor"],
    [418, "desconhecida"],
    [405, "desconhecida"],
  ];

  it.each(tabela)("status %i sem envelope vira %s", (status, tipo) => {
    expect(mapear(status, "nao e envelope").tipo).toBe(tipo);
  });

  it("codigo desconhecido cai no status", () => {
    expect(mapear(409, { internalCode: "CODIGO_NOVO" }).tipo).toBe("conflito");
  });

  it("codigo de formato invalido e ignorado", () => {
    expect(lerEnvelope({ internalCode: "codigo com espaco" })).toBeNull();
  });

  it("status fora da tabela guarda so o numero", () => {
    expect(mapear(418, null)).toEqual({ tipo: "desconhecida", status: 418 });
  });
});

describe("lerEnvelope", () => {
  it.each([null, undefined, "x", 1, [], [{ internalCode: "CONFLITO" }]])(
    "rejeita %j",
    (corpo) => {
      expect(lerEnvelope(corpo)).toBeNull();
    },
  );

  it("limita a quantidade de campos", () => {
    const response = Array.from({ length: 100 }, (_, i) => ({ campo: `c${i}` }));
    expect(lerEnvelope({ internalCode: "VALIDACAO_FALHOU", response })?.campos).toHaveLength(20);
  });
});

describe("Retry-After", () => {
  it("usa segundos inteiros", () => {
    expect(mapear(429, { internalCode: "LIMITE_EXCEDIDO" }, "12")).toEqual({
      tipo: "limiteExcedido",
      segundos: 12,
    });
  });

  it("sem cabecalho nao inventa um tempo", () => {
    expect(mapear(429, { internalCode: "LIMITE_EXCEDIDO" })).toEqual({
      tipo: "limiteExcedido",
    });
  });

  it.each([
    ["0", 1],
    ["999999", 3600],
  ])("limita %s a %i", (entrada, esperado) => {
    expect(lerRetryAfter(entrada)).toBe(esperado);
  });

  it.each(["abc", "-3", "1.5", "Wed, 21 Oct 2026 07:28:00 GMT", ""])(
    "ignora %j",
    (entrada) => {
      expect(lerRetryAfter(entrada)).toBeUndefined();
    },
  );
});

describe("mensagemDaFalha", () => {
  it("usa texto do app, com o tempo de espera", () => {
    expect(mensagemDaFalha({ tipo: "limiteExcedido", segundos: 7 })).toBe(
      "Muitas tentativas. Aguarde 7 s.",
    );
    expect(mensagemDaFalha({ tipo: "acessoNegado" })).toBe(
      "Você não tem permissão para esta ação.",
    );
  });

  it("tem texto para todos os tipos", () => {
    const todas: PainelFailure[] = [
      { tipo: "naoAutenticado" },
      { tipo: "tokenGoogleInvalido" },
      { tipo: "gestorNaoAutorizado" },
      { tipo: "acessoNegado" },
      { tipo: "naoEncontrado" },
      { tipo: "conflito" },
      { tipo: "requisicaoInvalida", campos: [] },
      { tipo: "limiteExcedido" },
      { tipo: "servicoIndisponivel" },
      { tipo: "servidor" },
      { tipo: "semConexao" },
      { tipo: "tempoEsgotado" },
      { tipo: "respostaInvalida" },
      { tipo: "desconhecida" },
    ];
    for (const falha of todas) {
      expect(mensagemDaFalha(falha).length).toBeGreaterThan(5);
    }
  });
});
