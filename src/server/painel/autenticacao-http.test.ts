// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { criarClienteBackend } from "@/server/api/client";
import type { Resultado } from "@/server/api/falhas";

import { criarAutenticacaoHttp } from "./autenticacao-http";

const BASE = "https://api.exemplo.test";
const CHAVE_PAINEL = "CHAVE-SENTINELA-0123456789-abcdefghijkl";
const TOKEN = "TOKEN-SENTINELA-123";
const VINCULO = "v".repeat(43);
const NONCE = "bm9uY2U.YXNzaW5hdHVyYQ";
const MENSAGEM_SERVIDOR = "MENSAGEM-SENTINELA-DO-SERVIDOR";
const EXPIRA = "2026-11-23T20:00:00Z";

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
  return { auth: criarAutenticacaoHttp(cliente), chamadas };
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

const SESSAO_OK = {
  accessToken: TOKEN,
  accessTokenExpiraEm: EXPIRA,
  gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" },
};

describe("iniciar (POST /gestor/sessao/nonce)", () => {
  it("chama a rota sem corpo, sem bearer, com redirect: error e le nonce, vinculo e expiracao", async () => {
    const { auth, chamadas } = montar(json({ nonce: NONCE, vinculo: VINCULO, expiraEm: EXPIRA }));

    const r = await auth.iniciar();

    expect(r).toEqual({ ok: true, valor: { nonce: NONCE, vinculo: VINCULO, expiraEm: EXPIRA } });
    expect(chamadas).toHaveLength(1);
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/sessao/nonce`);
    expect(chamadas[0]?.init.method).toBe("POST");
    expect(chamadas[0]?.init.body).toBeUndefined();
    expect(chamadas[0]?.init.redirect).toBe("error");
    expect(cabecalhos(chamadas[0])).not.toHaveProperty("Authorization");
    expect(cabecalhos(chamadas[0])).not.toHaveProperty("Content-Type");
  });

  it("repassa o IP e a chave do painel so quando ha IP", async () => {
    const { auth, chamadas } = montar(json({ nonce: NONCE, vinculo: VINCULO, expiraEm: EXPIRA }));

    await auth.iniciar("203.0.113.9");
    await auth.iniciar();

    expect(cabecalhos(chamadas[0])).toMatchObject({
      "X-Repara-Cliente-Ip": "203.0.113.9",
      "X-Repara-Painel-Chave": CHAVE_PAINEL,
    });
    expect(cabecalhos(chamadas[1])).not.toHaveProperty("X-Repara-Cliente-Ip");
    expect(cabecalhos(chamadas[1])).not.toHaveProperty("X-Repara-Painel-Chave");
  });

  it.each([
    ["nonce ausente", { vinculo: VINCULO, expiraEm: EXPIRA }],
    ["nonce com caractere invalido", { nonce: "a b", vinculo: VINCULO, expiraEm: EXPIRA }],
    ["vinculo curto", { nonce: NONCE, vinculo: "curto", expiraEm: EXPIRA }],
    ["vinculo com caractere invalido", { nonce: NONCE, vinculo: `${"v".repeat(42)}+`, expiraEm: EXPIRA }],
    ["expiracao invalida", { nonce: NONCE, vinculo: VINCULO, expiraEm: "amanha" }],
    ["tipos errados", { nonce: 1, vinculo: 2, expiraEm: 3 }],
  ])("resposta com %s e respostaInvalida", async (_nome, corpo) => {
    const { auth } = montar(json(corpo));
    expect(tipo(await auth.iniciar())).toBe("respostaInvalida");
  });

  it.each([
    [429, "LIMITE_EXCEDIDO", "limiteExcedido"],
    [503, "LOGIN_GOOGLE_INDISPONIVEL", "servicoIndisponivel"],
    [503, "SERVICO_INDISPONIVEL", "servicoIndisponivel"],
    [413, "CORPO_MUITO_GRANDE", "requisicaoInvalida"],
    [500, "ERRO_INTERNO", "servidor"],
  ])("%i %s vira %s", async (status, codigo, esperado) => {
    const { auth } = montar(erro(status, codigo));
    const r = await auth.iniciar();
    expect(tipo(r)).toBe(esperado);
    expect(JSON.stringify(r)).not.toContain(MENSAGEM_SERVIDOR);
  });

  it("429 guarda o Retry-After", async () => {
    const { auth } = montar(erro(429, "LIMITE_EXCEDIDO", { "Retry-After": "90" }));
    expect(await auth.iniciar()).toEqual({ ok: false, falha: { tipo: "limiteExcedido", segundos: 90 } });
  });

  it("falha de rede vira semConexao", async () => {
    const { auth } = montar(() => Promise.reject(new TypeError("fetch failed")));
    expect(tipo(await auth.iniciar())).toBe("semConexao");
  });
});

describe("entrar (POST /gestor/sessao)", () => {
  const PEDIDO = { idToken: "ID-TOKEN-SENTINELA", vinculo: VINCULO };

  it("envia so idToken e vinculo como JSON e devolve a sessao", async () => {
    const { auth, chamadas } = montar(json(SESSAO_OK));

    const r = await auth.entrar(PEDIDO, "2001:db8::1");

    expect(r).toEqual({
      ok: true,
      valor: { token: TOKEN, expiraEm: EXPIRA, gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" } },
    });
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/sessao`);
    expect(chamadas[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(chamadas[0]?.init.body))).toEqual({
      idToken: "ID-TOKEN-SENTINELA",
      vinculo: VINCULO,
    });
    expect(cabecalhos(chamadas[0])).toMatchObject({
      "Content-Type": "application/json",
      "X-Repara-Cliente-Ip": "2001:db8::1",
    });
    expect(cabecalhos(chamadas[0])).not.toHaveProperty("Authorization");
    expect(chamadas[0]?.init.redirect).toBe("error");
  });

  it("aceita o papel ADMINISTRADOR", async () => {
    const { auth } = montar(json({ ...SESSAO_OK, gestor: { nome: "Admin", papel: "ADMINISTRADOR" } }));
    const r = await auth.entrar(PEDIDO);
    expect(r.ok && r.valor.gestor.papel).toBe("ADMINISTRADOR");
  });

  it.each([
    ["papel USUARIO", { ...SESSAO_OK, gestor: { nome: "X", papel: "USUARIO" } }],
    ["papel desconhecido", { ...SESSAO_OK, gestor: { nome: "X", papel: "ROOT" } }],
    ["gestor ausente", { accessToken: TOKEN, accessTokenExpiraEm: EXPIRA }],
    ["nome vazio", { ...SESSAO_OK, gestor: { nome: "", papel: "SERVIDOR_PUBLICO" } }],
    ["token vazio", { ...SESSAO_OK, accessToken: "" }],
    ["token enorme", { ...SESSAO_OK, accessToken: "t".repeat(5000) }],
    ["expiracao invalida", { ...SESSAO_OK, accessTokenExpiraEm: "nunca" }],
    ["corpo e lista", []],
  ])("resposta com %s e respostaInvalida", async (_nome, corpo) => {
    const { auth } = montar(json(corpo));
    expect(tipo(await auth.entrar(PEDIDO))).toBe("respostaInvalida");
  });

  it.each([
    [401, "TOKEN_GOOGLE_INVALIDO", "tokenGoogleInvalido"],
    [403, "GESTOR_NAO_AUTORIZADO", "gestorNaoAutorizado"],
    [429, "LIMITE_EXCEDIDO", "limiteExcedido"],
    [503, "LOGIN_GOOGLE_INDISPONIVEL", "servicoIndisponivel"],
    [503, "SERVICO_INDISPONIVEL", "servicoIndisponivel"],
    [400, "VALIDACAO_FALHOU", "requisicaoInvalida"],
    [413, "CORPO_MUITO_GRANDE", "requisicaoInvalida"],
    [409, "CONFLITO", "conflito"],
  ])("%i %s vira %s e nunca carrega o texto do servidor", async (status, codigo, esperado) => {
    const { auth } = montar(erro(status, codigo));
    const r = await auth.entrar(PEDIDO);
    expect(tipo(r)).toBe(esperado);
    expect(JSON.stringify(r)).not.toContain(MENSAGEM_SERVIDOR);
  });

  it("403 sem envelope ainda e acessoNegado, nao gestorNaoAutorizado", async () => {
    const { auth } = montar(new Response("", { status: 403 }));
    expect(tipo(await auth.entrar(PEDIDO))).toBe("acessoNegado");
  });
});

describe("gestorAtual (GET /gestor/me)", () => {
  it("manda o bearer e le nome e papel", async () => {
    const { auth, chamadas } = montar(json({ nome: "Admin", papel: "ADMINISTRADOR" }));

    const r = await auth.gestorAtual(TOKEN);

    expect(r).toEqual({ ok: true, valor: { nome: "Admin", papel: "ADMINISTRADOR" } });
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/me`);
    expect(chamadas[0]?.init.method).toBe("GET");
    expect(cabecalhos(chamadas[0])).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
    expect(chamadas[0]?.init.redirect).toBe("error");
  });

  it.each([
    ["papel USUARIO", { nome: "X", papel: "USUARIO" }],
    ["sem nome", { papel: "SERVIDOR_PUBLICO" }],
  ])("%s e respostaInvalida", async (_nome, corpo) => {
    const { auth } = montar(json(corpo));
    expect(tipo(await auth.gestorAtual(TOKEN))).toBe("respostaInvalida");
  });

  it.each([
    [401, "NAO_AUTENTICADO", "naoAutenticado"],
    [403, "ACESSO_NEGADO", "acessoNegado"],
    [503, "SERVICO_INDISPONIVEL", "servicoIndisponivel"],
    [429, "LIMITE_EXCEDIDO", "limiteExcedido"],
  ])("%i %s vira %s", async (status, codigo, esperado) => {
    const { auth } = montar(erro(status, codigo));
    expect(tipo(await auth.gestorAtual(TOKEN))).toBe(esperado);
  });
});

describe("encerrar (POST /gestor/sessao/encerrar)", () => {
  it("204 e sucesso, com bearer e sem corpo", async () => {
    const { auth, chamadas } = montar(new Response(null, { status: 204 }));

    expect(await auth.encerrar(TOKEN)).toEqual({ ok: true, valor: undefined });

    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/sessao/encerrar`);
    expect(chamadas[0]?.init.method).toBe("POST");
    expect(chamadas[0]?.init.body).toBeUndefined();
    expect(cabecalhos(chamadas[0])).toMatchObject({ Authorization: `Bearer ${TOKEN}` });
  });

  it("401 (ja revogada) conta como sucesso", async () => {
    const { auth } = montar(erro(401, "NAO_AUTENTICADO"));
    expect(await auth.encerrar(TOKEN)).toEqual({ ok: true, valor: undefined });
  });

  it.each([
    [403, "ACESSO_NEGADO", "acessoNegado"],
    [503, "SERVICO_INDISPONIVEL", "servicoIndisponivel"],
    [500, "ERRO_INTERNO", "servidor"],
  ])("%i %s continua sendo falha (%s)", async (status, codigo, esperado) => {
    const { auth } = montar(erro(status, codigo));
    expect(tipo(await auth.encerrar(TOKEN))).toBe(esperado);
  });

  it("falha de rede e falha, nao excecao", async () => {
    const { auth } = montar(() => Promise.reject(new TypeError("fetch failed")));
    expect(tipo(await auth.encerrar(TOKEN))).toBe("semConexao");
  });
});
