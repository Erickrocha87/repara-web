// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import { criarClienteBackend, type EventoDeLog } from "@/server/api/client";

import { criarAutenticacaoHttp } from "./autenticacao-http";

/** `POST /gestor/sessao/senha` (login e-mail/senha spec AC-16, AC-18). Fake `fetch`, no network. */

const BASE = "https://api.exemplo.test";
const CHAVE = "chave-de-teste-0123456789-abcdefghijkl";
const EMAIL = "ana.sentinela@exemplo.test";
const SENHA = "senha-sentinela-nao-vaza";
const SESSAO = {
  accessToken: "token-novo",
  accessTokenExpiraEm: "2026-12-02T20:00:00.000Z",
  gestor: { nome: "Ana", papel: "SERVIDOR_PUBLICO" },
};

type Chamada = { url: URL; init: RequestInit };

function montar(resposta: () => Response) {
  const chamadas: Chamada[] = [];
  const eventos: EventoDeLog[] = [];
  const falso = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    chamadas.push({ url: new URL(String(url)), init: init ?? {} });
    return resposta();
  });
  const cliente = criarClienteBackend({
    baseUrl: BASE,
    fetch: falso as unknown as typeof fetch,
    chavePainel: CHAVE,
    registrar: (evento) => eventos.push(evento),
  });
  return { chamadas, eventos, autenticacao: criarAutenticacaoHttp(cliente) };
}

const json = (status: number, corpo: unknown, cabecalhos: Record<string, string> = {}) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json", ...cabecalhos },
  });

describe("entrarComSenha", () => {
  it("envia um POST JSON so com e-mail e senha no corpo, sem bearer, sem redirect e sem cache", async () => {
    const { chamadas, autenticacao } = montar(() => json(200, SESSAO));

    const resultado = await autenticacao.entrarComSenha({ email: EMAIL, senha: SENHA }, "203.0.113.7");

    expect(resultado).toEqual({
      ok: true,
      valor: {
        token: "token-novo",
        expiraEm: "2026-12-02T20:00:00.000Z",
        gestor: { nome: "Ana", papel: "SERVIDOR_PUBLICO" },
      },
    });
    expect(chamadas).toHaveLength(1);
    const [chamada] = chamadas;
    expect(chamada?.init.method).toBe("POST");
    expect(chamada?.url.origin).toBe(BASE);
    expect(chamada?.url.pathname).toBe("/gestor/sessao/senha");
    expect(chamada?.url.search).toBe("");
    expect(chamada?.url.href).not.toContain(SENHA);
    expect(chamada?.url.href).not.toContain("sentinela");
    expect(chamada?.init.redirect).toBe("error");
    expect(chamada?.init.cache).toBe("no-store");
    const cabecalhos = chamada?.init.headers as Record<string, string>;
    expect(cabecalhos.Authorization).toBeUndefined();
    expect(cabecalhos["Content-Type"]).toContain("application/json");
    expect(JSON.parse(String(chamada?.init.body))).toEqual({ email: EMAIL, senha: SENHA });
  });

  it("repassa o IP do cliente com a chave do painel, como as outras rotas de login", async () => {
    const { chamadas, autenticacao } = montar(() => json(200, SESSAO));

    await autenticacao.entrarComSenha({ email: EMAIL, senha: SENHA }, "203.0.113.7");

    const cabecalhos = chamadas[0]?.init.headers as Record<string, string>;
    expect(cabecalhos["X-Repara-Cliente-Ip"]).toBe("203.0.113.7");
    expect(cabecalhos["X-Repara-Painel-Chave"]).toBe(CHAVE);
  });

  it("401 CREDENCIAIS_INVALIDAS vira credenciaisInvalidas e nao reenvia", async () => {
    const { chamadas, autenticacao } = montar(() =>
      json(401, { statusCode: 401, internalCode: "CREDENCIAIS_INVALIDAS", message: EMAIL }),
    );

    const resultado = await autenticacao.entrarComSenha({ email: EMAIL, senha: SENHA });

    expect(resultado).toEqual({ ok: false, falha: { tipo: "credenciaisInvalidas" } });
    expect(JSON.stringify(resultado)).not.toContain(EMAIL);
    expect(chamadas).toHaveLength(1);
  });

  it.each([
    ["503 LOGIN_SENHA_INDISPONIVEL", 503, "LOGIN_SENHA_INDISPONIVEL", "servicoIndisponivel"],
    ["503 SERVICO_INDISPONIVEL", 503, "SERVICO_INDISPONIVEL", "servicoIndisponivel"],
    ["400 VALIDACAO_FALHOU", 400, "VALIDACAO_FALHOU", "requisicaoInvalida"],
    ["413 CORPO_MUITO_GRANDE", 413, "CORPO_MUITO_GRANDE", "requisicaoInvalida"],
    ["415 TIPO_MIDIA_NAO_SUPORTADO", 415, "TIPO_MIDIA_NAO_SUPORTADO", "requisicaoInvalida"],
  ])("%s", async (_nome, status, internalCode, tipo) => {
    const { autenticacao } = montar(() => json(status, { statusCode: status, internalCode }));

    const resultado = await autenticacao.entrarComSenha({ email: EMAIL, senha: SENHA });

    expect(resultado.ok).toBe(false);
    if (!resultado.ok) expect(resultado.falha.tipo).toBe(tipo);
  });

  it("429 LIMITE_EXCEDIDO guarda o Retry-After", async () => {
    const { autenticacao } = montar(() =>
      json(429, { statusCode: 429, internalCode: "LIMITE_EXCEDIDO" }, { "Retry-After": "600" }),
    );

    expect(await autenticacao.entrarComSenha({ email: EMAIL, senha: SENHA })).toEqual({
      ok: false,
      falha: { tipo: "limiteExcedido", segundos: 600 },
    });
  });

  it("resposta de sucesso malformada e respostaInvalida", async () => {
    const { autenticacao } = montar(() => json(200, { accessToken: "x" }));

    expect(await autenticacao.entrarComSenha({ email: EMAIL, senha: SENHA })).toEqual({
      ok: false,
      falha: { tipo: "respostaInvalida" },
    });
  });

  it("nunca coloca e-mail ou senha no log: so metodo, rota, status e codigo", async () => {
    const { eventos, autenticacao } = montar(() =>
      json(401, { statusCode: 401, internalCode: "CREDENCIAIS_INVALIDAS" }),
    );

    await autenticacao.entrarComSenha({ email: EMAIL, senha: SENHA });

    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ metodo: "POST", rota: "/gestor/sessao/senha", status: 401 });
    const texto = JSON.stringify(eventos);
    expect(texto).not.toContain(EMAIL);
    expect(texto).not.toContain(SENHA);
  });
});
