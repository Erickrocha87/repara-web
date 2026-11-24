// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NOME_COOKIE, NOME_COOKIE_LOGIN } from "@/server/session/cookie";

import { GET } from "./route";

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  tratar: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nome: string) => {
      const valor = mocks.jar.get(nome);
      return valor === undefined ? undefined : { name: nome, value: valor };
    },
  }),
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.5" }),
}));

vi.mock("next/server", async (importarOriginal) => {
  const real = await importarOriginal<typeof import("next/server")>();
  return { ...real, connection: async () => undefined };
});

vi.mock("@/features/entrar/retorno-google", () => ({ tratarRetornoGoogle: mocks.tratar }));

function pedido(consulta = "code=C&state=S"): Request {
  return new Request(`https://painel.exemplo.test/entrar/google/retorno?${consulta}`);
}

function cookiesDaResposta(resposta: Response): string[] {
  return resposta.headers.getSetCookie();
}

beforeEach(() => {
  mocks.jar.clear();
  mocks.tratar.mockReset().mockResolvedValue({ destino: "/entrar?erro=tenteNovamente" });
});

describe("GET /entrar/google/retorno", () => {
  it("entrega ao tratador a URL, os dois cookies e os cabecalhos", async () => {
    mocks.jar.set(NOME_COOKIE_LOGIN, "valor-login");
    mocks.jar.set(NOME_COOKIE, "valor-sessao");

    await GET(pedido("code=C1&state=S1"));

    const entrada = mocks.tratar.mock.calls[0]?.[0] as {
      url: URL;
      cookieLogin?: string;
      cookieSessao?: string;
      cabecalhos: Headers;
    };
    expect(entrada.url.searchParams.get("code")).toBe("C1");
    expect(entrada.url.searchParams.get("state")).toBe("S1");
    expect(entrada.cookieLogin).toBe("valor-login");
    expect(entrada.cookieSessao).toBe("valor-sessao");
    expect(entrada.cabecalhos.get("x-forwarded-for")).toBe("203.0.113.5");
  });

  it("falha: 303 relativo, sem cache, apaga o cookie de login com os atributos do __Host- e nao grava sessao", async () => {
    const resposta = await GET(pedido());

    expect(resposta.status).toBe(303);
    expect(resposta.headers.get("Location")).toBe("/entrar?erro=tenteNovamente");
    expect(resposta.headers.get("Cache-Control")).toBe("no-store");
    const cookies = cookiesDaResposta(resposta);
    expect(cookies).toHaveLength(1);
    const limpo = cookies[0] ?? "";
    expect(limpo).toContain(`${NOME_COOKIE_LOGIN}=;`);
    expect(limpo).toMatch(/Max-Age=0/i);
    expect(limpo).toMatch(/Secure/i);
    expect(limpo).toMatch(/HttpOnly/i);
    expect(limpo).toMatch(/Path=\//i);
    expect(limpo).not.toMatch(/Domain=/i);
    expect(limpo).toMatch(/SameSite=lax/i);
  });

  it("sucesso: grava a sessao selada com Max-Age e SEMPRE apaga o cookie de login", async () => {
    mocks.tratar.mockResolvedValue({ destino: "/demandas", sessao: { valor: "SELO-DA-SESSAO", maxAge: 1234 } });

    const resposta = await GET(pedido());

    expect(resposta.status).toBe(303);
    expect(resposta.headers.get("Location")).toBe("/demandas");
    const cookies = cookiesDaResposta(resposta);
    expect(cookies).toHaveLength(2);
    const sessao = cookies.find((c) => c.startsWith(`${NOME_COOKIE}=`)) ?? "";
    expect(sessao).toContain("SELO-DA-SESSAO");
    expect(sessao).toMatch(/Max-Age=1234/i);
    expect(sessao).toMatch(/HttpOnly/i);
    expect(sessao).toMatch(/Secure/i);
    expect(sessao).toMatch(/SameSite=lax/i);
    expect(sessao).toMatch(/Path=\//i);
    expect(sessao).not.toMatch(/Domain=/i);
    const login = cookies.find((c) => c.startsWith(`${NOME_COOKIE_LOGIN}=`)) ?? "";
    expect(login).toMatch(/Max-Age=0/i);
  });

  it("o destino vem so do tratador: nada da requisicao vira Location", async () => {
    const resposta = await GET(pedido("code=C&state=S&next=https://evil.test&redirect=//evil.test"));
    expect(resposta.headers.get("Location")).toBe("/entrar?erro=tenteNovamente");
  });

  it("um erro inesperado do tratador vira 303 para indisponivel, apaga o cookie de login e nao loga", async () => {
    mocks.jar.set(NOME_COOKIE_LOGIN, "valor-login");
    mocks.tratar.mockRejectedValue(new Error("boom-segredo"));
    const espioes = (["log", "error", "warn", "info"] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );

    const resposta = await GET(pedido());

    expect(resposta.status).toBe(303);
    expect(resposta.headers.get("Location")).toBe("/entrar?erro=indisponivel");
    expect(resposta.headers.get("Cache-Control")).toBe("no-store");
    const cookies = cookiesDaResposta(resposta);
    expect(cookies).toHaveLength(1);
    expect(cookies[0]).toContain(`${NOME_COOKIE_LOGIN}=;`);
    expect(cookies[0]).toMatch(/Max-Age=0/i);
    for (const e of espioes) {
      expect(e).not.toHaveBeenCalled();
      e.mockRestore();
    }
  });
});
