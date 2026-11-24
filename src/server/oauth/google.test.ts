// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

import type { ConfigGoogle } from "@/server/config";

import {
  codigoPareceValido,
  desafioS256,
  ENDPOINT_AUTORIZACAO,
  ENDPOINT_TOKEN,
  gerarState,
  gerarVerificador,
  TIMEOUT_TROCA_MS,
  textosIguais,
  trocarCodigo,
  urlDeAutorizacao,
  urlDeRetorno,
} from "./google";

const GOOGLE: ConfigGoogle = {
  clientId: "cliente-123.apps.googleusercontent.test",
  clientSecret: "SEGREDO-SENTINELA-DO-CLIENTE",
  urlPublica: "https://painel.exemplo.test",
};
function jwtCom(carga: unknown): string {
  const parte = (v: unknown): string => Buffer.from(JSON.stringify(v)).toString("base64url");
  return `${parte({ alg: "RS256" })}.${parte(carga)}.c2lnbmF0dXJh`;
}
const ID_TOKEN = jwtCom({ iss: "https://accounts.google.com", aud: GOOGLE.clientId, sub: "1" });

describe("PKCE", () => {
  it("o desafio S256 segue o vetor de teste da RFC 7636 (apendice B)", () => {
    expect(desafioS256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("verificador tem 43 caracteres base64url e e diferente a cada vez", () => {
    const a = gerarVerificador();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(gerarVerificador()).not.toBe(a);
  });

  it("state tem 43 caracteres base64url e e diferente a cada vez", () => {
    const a = gerarState();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(gerarState()).not.toBe(a);
  });
});

describe("textosIguais", () => {
  it("compara tamanhos diferentes sem lancar", () => {
    expect(textosIguais("abc", "abc")).toBe(true);
    expect(textosIguais("abc", "abd")).toBe(false);
    expect(textosIguais("abc", "abcd")).toBe(false);
    expect(textosIguais("", "a")).toBe(false);
  });
});

describe("urlDeAutorizacao", () => {
  const url = new URL(
    urlDeAutorizacao({ google: GOOGLE, nonce: "NONCE.X", state: "STATE-X", verificador: "v".repeat(43) }),
  );

  it("usa o endpoint de autorizacao do Google", () => {
    expect(`${url.origin}${url.pathname}`).toBe(ENDPOINT_AUTORIZACAO);
  });

  it("pede code com PKCE S256, escopo openid email, nonce, state e o retorno fixo", () => {
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: GOOGLE.clientId,
      redirect_uri: "https://painel.exemplo.test/entrar/google/retorno",
      response_type: "code",
      scope: "openid email",
      nonce: "NONCE.X",
      state: "STATE-X",
      code_challenge: desafioS256("v".repeat(43)),
      code_challenge_method: "S256",
      prompt: "select_account",
    });
  });

  it("nunca leva o client secret nem o verificador", () => {
    expect(url.toString()).not.toContain(GOOGLE.clientSecret);
    expect(url.toString()).not.toContain("v".repeat(43));
  });

  it("o retorno vem da configuracao, nao da requisicao", () => {
    expect(urlDeRetorno("https://outro.exemplo.test")).toBe("https://outro.exemplo.test/entrar/google/retorno");
  });
});

describe("codigoPareceValido", () => {
  it.each(["4/0AanR-x_y.z~1", "a", "A".repeat(2048)])("aceita %#", (code) => {
    expect(codigoPareceValido(code)).toBe(true);
  });

  it.each([null, "", " ", "a b", "a&b=c", "a\nb", "A".repeat(2049), "<x>", "%00"])("recusa %j", (code) => {
    expect(codigoPareceValido(code)).toBe(false);
  });
});

describe("trocarCodigo", () => {
  function montar(resposta: Response | (() => Response | Promise<Response>)) {
    const falso = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
    falso.mockImplementation(async () =>
      typeof resposta === "function" ? resposta() : resposta.clone(),
    );
    return { falso, executar: falso as unknown as typeof fetch };
  }

  function json(corpo: unknown, status = 200): Response {
    return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
  }

  const ENTRADA = { google: GOOGLE, code: "CODIGO-1", verificador: "v".repeat(43) };

  it("posta o formulario no endpoint de token, com timeout e sem seguir redirect, e devolve so o id_token", async () => {
    const { falso, executar } = montar(json({ id_token: ID_TOKEN, access_token: "ACCESS-SENTINELA" }));

    expect(await trocarCodigo(ENTRADA, executar)).toBe(ID_TOKEN);

    expect(falso).toHaveBeenCalledTimes(1);
    const [url, init] = falso.mock.calls[0] ?? [];
    expect(url).toBe(ENDPOINT_TOKEN);
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("error");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.headers).toMatchObject({ "Content-Type": "application/x-www-form-urlencoded" });
    expect(Object.fromEntries(new URLSearchParams(String(init?.body)))).toEqual({
      grant_type: "authorization_code",
      code: "CODIGO-1",
      client_id: GOOGLE.clientId,
      client_secret: GOOGLE.clientSecret,
      redirect_uri: "https://painel.exemplo.test/entrar/google/retorno",
      code_verifier: "v".repeat(43),
    });
    expect(String(url)).not.toContain(GOOGLE.clientSecret);
  });

  it("o limite de tempo e de 5 s", () => {
    expect(TIMEOUT_TROCA_MS).toBe(5000);
  });

  it.each([
    ["400 do Google", () => json({ error: "invalid_grant" }, 400)],
    ["401 do Google", () => json({ error: "invalid_client" }, 401)],
    ["500 do Google", () => json({}, 500)],
    ["sem id_token", () => json({ access_token: "x" })],
    ["id_token que nao e JWT", () => json({ id_token: "nao-e-jwt" })],
    ["id_token de tipo errado", () => json({ id_token: 1 })],
    ["id_token enorme", () => json({ id_token: `${"a".repeat(4096)}.b.c` })],
    ["corpo que nao e JSON", () => new Response("<html>", { status: 200 })],
    ["corpo que e lista", () => json([])],
    ["corpo enorme", () => new Response("x".repeat(70_000), { status: 200 })],
  ])("%s: undefined", async (_nome, resposta) => {
    const { executar } = montar(resposta);
    expect(await trocarCodigo(ENTRADA, executar)).toBeUndefined();
  });

  it("aceita o emissor sem esquema", async () => {
    const token = jwtCom({ iss: "accounts.google.com", aud: GOOGLE.clientId });
    const { executar } = montar(json({ id_token: token }));
    expect(await trocarCodigo(ENTRADA, executar)).toBe(token);
  });

  it.each([
    ["aud de outro cliente", { iss: "https://accounts.google.com", aud: "outro" }],
    ["sem aud", { iss: "https://accounts.google.com" }],
    ["iss de outro emissor", { iss: "https://evil.test", aud: GOOGLE.clientId }],
    ["sem iss", { aud: GOOGLE.clientId }],
    ["carga que nao e objeto", "texto"],
  ])("recusa cedo: %s", async (_nome, carga) => {
    const { executar } = montar(json({ id_token: jwtCom(carga) }));
    expect(await trocarCodigo(ENTRADA, executar)).toBeUndefined();
  });

  it("recusa carga que nao e JSON, sem lancar nem logar", async () => {
    const espiao = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const token = "eyJhbGciOiJSUzI1NiJ9.bm90LWpzb24.c2lnbmF0dXJh";
    const { executar } = montar(json({ id_token: token }));
    expect(await trocarCodigo(ENTRADA, executar)).toBeUndefined();
    expect(espiao).not.toHaveBeenCalled();
    espiao.mockRestore();
  });

  it("falha de rede, redirect e timeout: undefined, sem excecao", async () => {
    for (const erro of [new TypeError("fetch failed"), new DOMException("t", "TimeoutError")]) {
      const { executar } = montar(() => Promise.reject(erro));
      expect(await trocarCodigo(ENTRADA, executar)).toBeUndefined();
    }
  });
});
