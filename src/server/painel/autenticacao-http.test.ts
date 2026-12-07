// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { criarClienteBackend } from "@/server/api/client";
import type { Resultado } from "@/server/api/falhas";

import { criarAutenticacaoHttp } from "./autenticacao-http";

const BASE = "https://api.exemplo.test";
const CHAVE_PAINEL = "CHAVE-SENTINELA-0123456789-abcdefghijkl";
const TOKEN = "TOKEN-SENTINELA-123";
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

const TOKEN_CONVITE = "Ab_-".repeat(10) + "xyz";

describe("consultarConvite (POST /gestor/convite/consultar)", () => {
  const CONSULTA = { tipo: "CONVITE", papel: "SERVIDOR_PUBLICO", emailMascarado: "ma***@exemplo.test" };

  it("envia so o token no corpo, sem bearer, e le tipo, papel e e-mail mascarado", async () => {
    const { auth, chamadas } = montar(json(CONSULTA));

    expect(await auth.consultarConvite({ token: TOKEN_CONVITE })).toEqual({ ok: true, valor: CONSULTA });
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/convite/consultar`);
    expect(chamadas[0]?.init.method).toBe("POST");
    expect(JSON.parse(String(chamadas[0]?.init.body))).toEqual({ token: TOKEN_CONVITE });
    expect(cabecalhos(chamadas[0]).Authorization).toBeUndefined();
    expect(chamadas[0]?.url).not.toContain(TOKEN_CONVITE);
  });

  it("le a validade quando vem, e recusa uma validade ilegivel", async () => {
    const comPrazo = { ...CONSULTA, expiraEm: "2026-12-06T04:14:00Z" };
    expect(await montar(json(comPrazo)).auth.consultarConvite({ token: TOKEN_CONVITE })).toEqual({
      ok: true,
      valor: comPrazo,
    });
    expect(
      tipo(await montar(json({ ...CONSULTA, expiraEm: "ontem" })).auth.consultarConvite({ token: TOKEN_CONVITE })),
    ).toBe("respostaInvalida");
  });

  it("um token malformado nao sai do painel", async () => {
    const { auth, chamadas } = montar(json(CONSULTA));
    for (const token of ["", "curto", `${TOKEN_CONVITE}x`, "a".repeat(42) + "/"]) {
      expect(tipo(await auth.consultarConvite({ token }))).toBe("conviteInvalido");
    }
    expect(chamadas).toHaveLength(0);
  });

  it.each([
    ["tipo desconhecido", { ...CONSULTA, tipo: "OUTRO" }],
    ["papel USUARIO", { ...CONSULTA, papel: "USUARIO" }],
    ["e-mail sem mascara", { ...CONSULTA, emailMascarado: "maria@exemplo.test" }],
  ])("%s e respostaInvalida", async (_nome, corpo) => {
    expect(tipo(await montar(json(corpo)).auth.consultarConvite({ token: TOKEN_CONVITE }))).toBe(
      "respostaInvalida",
    );
  });

  it("410 CONVITE_INVALIDO vira conviteInvalido, sem texto do servidor", async () => {
    const r = await montar(erro(410, "CONVITE_INVALIDO")).auth.consultarConvite({ token: TOKEN_CONVITE });
    expect(r).toEqual({ ok: false, falha: { tipo: "conviteInvalido" } });
  });
});

describe("aceitarConvite (POST /gestor/convite/aceitar)", () => {
  it("envia token e senha no corpo e le a sessao, como um login", async () => {
    const { auth, chamadas } = montar(json(SESSAO_OK));

    const r = await auth.aceitarConvite({ token: TOKEN_CONVITE, senha: "uma frase longa" });

    expect(r).toEqual({
      ok: true,
      valor: { token: TOKEN, expiraEm: EXPIRA, gestor: { nome: "Gestora Fictícia", papel: "SERVIDOR_PUBLICO" } },
    });
    expect(chamadas[0]?.url).toBe(`${BASE}/gestor/convite/aceitar`);
    expect(JSON.parse(String(chamadas[0]?.init.body))).toEqual({ token: TOKEN_CONVITE, senha: "uma frase longa" });
  });

  it("nao repete o envio: um link usado nao serve de novo", async () => {
    const { auth, chamadas } = montar(erro(503, "SERVICO_INDISPONIVEL"));
    await auth.aceitarConvite({ token: TOKEN_CONVITE, senha: "uma frase longa" });
    expect(chamadas).toHaveLength(1);
  });

  it("410 e conviteInvalido; token malformado nao sai do painel", async () => {
    expect(
      tipo(await montar(erro(410, "CONVITE_INVALIDO")).auth.aceitarConvite({ token: TOKEN_CONVITE, senha: "x".repeat(12) })),
    ).toBe("conviteInvalido");
    const { auth, chamadas } = montar(json(SESSAO_OK));
    expect(tipo(await auth.aceitarConvite({ token: "x", senha: "x".repeat(12) }))).toBe("conviteInvalido");
    expect(chamadas).toHaveLength(0);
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
