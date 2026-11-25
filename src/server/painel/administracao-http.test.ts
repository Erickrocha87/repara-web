// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { criarClienteBackend } from "@/server/api/client";
import type { Resultado } from "@/server/api/falhas";

import { criarAdministracaoHttp } from "./administracao-http";

const BASE = "https://api.exemplo.test";
const CHAVE_PAINEL = "CHAVE-SENTINELA-0123456789-abcdefghijkl";
const TOKEN = "TOKEN-SENTINELA-123";
const MENSAGEM_SERVIDOR = "MENSAGEM-SENTINELA-DO-SERVIDOR";
const EMAIL = "maria.silva@exemplo.test";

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
  const falso = vi.fn((url: string | URL | Request, init?: RequestInit) => {
    chamadas.push({ url: String(url), init: init ?? {} });
    return typeof resposta === "function" ? resposta() : Promise.resolve(resposta.clone());
  });
  const cliente = criarClienteBackend({
    baseUrl: BASE,
    fetch: falso as unknown as typeof fetch,
    chavePainel: CHAVE_PAINEL,
  });
  return { adm: criarAdministracaoHttp(cliente, TOKEN), chamadas };
}

function cabecalhos(chamada: Chamada | undefined): Record<string, string> {
  const h = chamada?.init.headers;
  return typeof h === "object" && h !== null && !Array.isArray(h) && !(h instanceof Headers)
    ? h
    : {};
}

function tipo<T>(r: Resultado<T>): string {
  return r.ok ? "ok" : r.falha.tipo;
}

const LINHA = {
  id: 3,
  nome: "Maria Silva",
  email: EMAIL,
  papel: "SERVIDOR_PUBLICO",
  ativo: true,
  vinculado: true,
  eu: false,
  criadoEm: "2026-11-01T10:00:00Z",
  ultimoLoginEm: "2026-11-20T08:00:00Z",
};

describe("listar (GET /gestor/admin/servidores)", () => {
  it("chama a rota com o bearer, sem corpo, sem IP, com redirect: error, e le as linhas", async () => {
    const { adm, chamadas } = montar(json({ itens: [LINHA] }));

    const r = await adm.listar();

    expect(r).toEqual({ ok: true, valor: [LINHA] });
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/admin/servidores`);
    expect(chamadas[0]?.init.method).toBe("GET");
    expect(chamadas[0]?.init.body).toBeUndefined();
    expect(chamadas[0]?.init.redirect).toBe("error");
    expect(cabecalhos(chamadas[0]).Authorization).toBe(`Bearer ${TOKEN}`);
    // The client IP belongs to the sign-in only: nothing is forwarded here.
    expect(cabecalhos(chamadas[0])).not.toHaveProperty("X-Repara-Cliente-Ip");
    expect(cabecalhos(chamadas[0])).not.toHaveProperty("X-Repara-Painel-Chave");
  });

  it("ultimoLoginEm ausente (nunca entrou) continua ausente; lista vazia e valida", async () => {
    const semLogin: Record<string, unknown> = { ...LINHA, vinculado: false };
    delete semLogin.ultimoLoginEm;
    const { adm } = montar(json({ itens: [semLogin] }));
    const r = await adm.listar();
    expect(r.ok && r.valor[0]).toEqual(semLogin);
    expect(r.ok && "ultimoLoginEm" in (r.valor[0] ?? {})).toBe(false);

    expect(await montar(json({ itens: [] })).adm.listar()).toEqual({ ok: true, valor: [] });
  });

  it("le eu: true so na linha que o backend marca", async () => {
    const { adm } = montar(json({ itens: [{ ...LINHA, eu: true }, { ...LINHA, id: 4 }] }));
    const r = await adm.listar();
    expect(r.ok && r.valor.map((s) => s.eu)).toEqual([true, false]);
  });

  it("eu ausente (backend antigo) le como false, sem invalidar a lista", async () => {
    const semEu: Record<string, unknown> = { ...LINHA };
    delete semEu.eu;
    const r = await montar(json({ itens: [semEu] })).adm.listar();
    expect(r).toEqual({ ok: true, valor: [{ ...LINHA, eu: false }] });
  });

  it.each([
    ["texto", "true"],
    ["numero", 1],
    ["nulo", null],
  ])("eu %s (presente e nao booleano) e respostaInvalida", async (_nome, eu) => {
    expect(tipo(await montar(json({ itens: [{ ...LINHA, eu }] })).adm.listar())).toBe(
      "respostaInvalida",
    );
  });

  it("ignora campos desconhecidos e nao os repassa", async () => {
    const { adm } = montar(json({ itens: [{ ...LINHA, googleSub: "SUB-SENTINELA" }] }));
    const r = await adm.listar();
    expect(JSON.stringify(r)).not.toContain("SUB-SENTINELA");
  });

  it.each([
    ["sem itens", {}],
    ["itens nao e lista", { itens: "x" }],
    ["id nao numerico", { itens: [{ ...LINHA, id: "3" }] }],
    ["id zero", { itens: [{ ...LINHA, id: 0 }] }],
    ["nome vazio", { itens: [{ ...LINHA, nome: "" }] }],
    ["email vazio", { itens: [{ ...LINHA, email: "" }] }],
    ["email longo demais", { itens: [{ ...LINHA, email: `${"a".repeat(161)}@x.co` }] }],
    ["papel USUARIO", { itens: [{ ...LINHA, papel: "USUARIO" }] }],
    ["papel em minusculas", { itens: [{ ...LINHA, papel: "administrador" }] }],
    ["ativo nao booleano", { itens: [{ ...LINHA, ativo: "true" }] }],
    ["vinculado ausente", { itens: [{ ...LINHA, vinculado: undefined }] }],
    ["criadoEm invalido", { itens: [{ ...LINHA, criadoEm: "ontem" }] }],
    ["ultimoLoginEm invalido", { itens: [{ ...LINHA, ultimoLoginEm: "ontem" }] }],
    ["uma linha ruim invalida a lista", { itens: [LINHA, { ...LINHA, id: -1 }] }],
  ])("resposta com %s e respostaInvalida", async (_nome, corpo) => {
    expect(tipo(await montar(json(corpo)).adm.listar())).toBe("respostaInvalida");
  });

  it.each([
    [401, "NAO_AUTENTICADO", "naoAutenticado"],
    [403, "ACESSO_NEGADO", "acessoNegado"],
    [429, "LIMITE_EXCEDIDO", "limiteExcedido"],
    [503, "SERVICO_INDISPONIVEL", "servicoIndisponivel"],
    [500, "ERRO_INTERNO", "servidor"],
  ])("%i %s vira %s sem texto do servidor", async (status, codigo, esperado) => {
    const r = await montar(erro(status, codigo)).adm.listar();
    expect(tipo(r)).toBe(esperado);
    expect(JSON.stringify(r)).not.toContain(MENSAGEM_SERVIDOR);
  });

  it("falha de rede vira semConexao", async () => {
    const { adm } = montar(() => Promise.reject(new TypeError("fetch failed")));
    expect(tipo(await adm.listar())).toBe("semConexao");
  });
});

describe("autorizar (POST /gestor/admin/servidores)", () => {
  const PEDIDO = { email: EMAIL, papel: "SERVIDOR_PUBLICO" } as const;

  it("envia so email e papel como JSON, com o bearer, e 201 e uma linha nova", async () => {
    const { adm, chamadas } = montar(json(LINHA, 201));

    const r = await adm.autorizar(PEDIDO);

    expect(r).toEqual({ ok: true, valor: { servidor: LINHA, reativado: false } });
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/admin/servidores`);
    expect(chamadas[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(chamadas[0]?.init.body))).toEqual({ email: EMAIL, papel: "SERVIDOR_PUBLICO" });
    expect(cabecalhos(chamadas[0]).Authorization).toBe(`Bearer ${TOKEN}`);
    expect(cabecalhos(chamadas[0])["Content-Type"]).toBe("application/json");
    expect(chamadas[0]?.init.redirect).toBe("error");
  });

  it("200 e uma linha reativada", async () => {
    const { adm } = montar(json({ ...LINHA, papel: "ADMINISTRADOR" }, 200));
    expect(await adm.autorizar({ email: EMAIL, papel: "ADMINISTRADOR" })).toEqual({
      ok: true,
      valor: { servidor: { ...LINHA, papel: "ADMINISTRADOR" }, reativado: true },
    });
  });

  it("um 2xx fora do contrato (202) e respostaInvalida", async () => {
    expect(tipo(await montar(json(LINHA, 202)).adm.autorizar(PEDIDO))).toBe("respostaInvalida");
  });

  it("corpo de sucesso que nao e uma linha e respostaInvalida", async () => {
    expect(tipo(await montar(json({ ok: true }, 201)).adm.autorizar(PEDIDO))).toBe("respostaInvalida");
  });

  it.each([
    [409, "CONFLITO", "conflito"],
    [400, "VALIDACAO_FALHOU", "requisicaoInvalida"],
    [400, "CORPO_ILEGIVEL", "requisicaoInvalida"],
    [415, "TIPO_MIDIA_NAO_SUPORTADO", "requisicaoInvalida"],
    [401, "NAO_AUTENTICADO", "naoAutenticado"],
    [403, "ACESSO_NEGADO", "acessoNegado"],
    [429, "LIMITE_EXCEDIDO", "limiteExcedido"],
    [503, "SERVICO_INDISPONIVEL", "servicoIndisponivel"],
  ])("%i %s vira %s sem texto do servidor nem o e-mail", async (status, codigo, esperado) => {
    const r = await montar(erro(status, codigo)).adm.autorizar(PEDIDO);
    expect(tipo(r)).toBe(esperado);
    expect(JSON.stringify(r)).not.toContain(MENSAGEM_SERVIDOR);
    expect(JSON.stringify(r)).not.toContain(EMAIL);
  });

  it("400 guarda so o nome do campo rejeitado", async () => {
    const corpo = {
      statusCode: 400,
      message: MENSAGEM_SERVIDOR,
      internalCode: "VALIDACAO_FALHOU",
      response: [{ campo: "email", mensagem: "TEXTO-DO-VALIDADOR" }],
    };
    const r = await montar(json(corpo, 400)).adm.autorizar(PEDIDO);
    expect(r).toEqual({ ok: false, falha: { tipo: "requisicaoInvalida", campos: ["email"] } });
  });

  it("nao repete a chamada sozinho (mutacao nao e idempotente aqui)", async () => {
    const { adm, chamadas } = montar(erro(503, "SERVICO_INDISPONIVEL"));
    await adm.autorizar(PEDIDO);
    expect(chamadas).toHaveLength(1);
  });
});

describe("desativar (POST /gestor/admin/servidores/{id}/desativar)", () => {
  it("chama o caminho fixo com o id, sem corpo, com o bearer, e 204 e sucesso", async () => {
    const { adm, chamadas } = montar(new Response(null, { status: 204 }));

    const r = await adm.desativar(3);

    expect(r).toEqual({ ok: true, valor: undefined });
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/admin/servidores/3/desativar`);
    expect(chamadas[0]?.init.method).toBe("POST");
    expect(chamadas[0]?.init.body).toBeUndefined();
    expect(cabecalhos(chamadas[0]).Authorization).toBe(`Bearer ${TOKEN}`);
    expect(cabecalhos(chamadas[0])).not.toHaveProperty("Content-Type");
    expect(chamadas[0]?.init.redirect).toBe("error");
  });

  it.each([
    [0],
    [-1],
    [1.5],
    [Number.NaN],
    [Number.POSITIVE_INFINITY],
    [2 ** 60],
    [1e21],
  ])("id %s nunca chega a rede", async (id) => {
    const { adm, chamadas } = montar(new Response(null, { status: 204 }));
    const r = await adm.desativar(id);
    expect(r).toEqual({ ok: false, falha: { tipo: "requisicaoInvalida", campos: ["id"] } });
    expect(chamadas).toHaveLength(0);
  });

  it.each([
    [409, "CONFLITO", "conflito"],
    [404, "RECURSO_NAO_ENCONTRADO", "naoEncontrado"],
    [400, "PARAMETRO_INVALIDO", "requisicaoInvalida"],
    [401, "NAO_AUTENTICADO", "naoAutenticado"],
    [403, "ACESSO_NEGADO", "acessoNegado"],
    [429, "LIMITE_EXCEDIDO", "limiteExcedido"],
    [503, "SERVICO_INDISPONIVEL", "servicoIndisponivel"],
  ])("%i %s vira %s sem texto do servidor", async (status, codigo, esperado) => {
    const r = await montar(erro(status, codigo)).adm.desativar(3);
    expect(tipo(r)).toBe(esperado);
    expect(JSON.stringify(r)).not.toContain(MENSAGEM_SERVIDOR);
  });

  it("429 guarda o Retry-After", async () => {
    const { adm } = montar(erro(429, "LIMITE_EXCEDIDO", { "Retry-After": "7" }));
    expect(await adm.desativar(3)).toEqual({ ok: false, falha: { tipo: "limiteExcedido", segundos: 7 } });
  });
});
