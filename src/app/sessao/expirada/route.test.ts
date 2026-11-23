// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { proxy } from "@/proxy";
import { NOME_COOKIE } from "@/server/session/cookie";
import { selar } from "@/server/session/selo";

import { GET } from "./route";

const mocks = vi.hoisted(() => ({ connection: vi.fn() }));

vi.mock("next/server", async (importarOriginal) => {
  const real = await importarOriginal<typeof import("next/server")>();
  return { ...real, connection: mocks.connection };
});

const SEGREDO_BYTES = new Uint8Array(32).fill(5);
const ORIGEM = "https://painel.exemplo.test";
const ambienteAntes = { ...process.env };

beforeEach(() => {
  mocks.connection.mockReset().mockResolvedValue(undefined);
  vi.stubEnv("NODE_ENV", "development");
  process.env.PAINEL_MODO = "demo";
  process.env.PAINEL_SESSION_SECRET = Buffer.from(SEGREDO_BYTES).toString("base64");
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, ambienteAntes);
});

const chamar = (cabecalhos: Record<string, string> = {}) =>
  GET(new Request(`${ORIGEM}/sessao/expirada`, { headers: cabecalhos }));

describe("GET /sessao/expirada", () => {
  it("clears the __Host- cookie with its attributes and redirects (303) to /entrar?expirou=1", async () => {
    const resposta = await chamar();

    expect(resposta.status).toBe(303);
    expect(resposta.headers.get("location")).toBe("/entrar?expirou=1");
    const limpeza = resposta.headers.get("set-cookie") ?? "";
    expect(limpeza).toContain(`${NOME_COOKIE}=;`);
    expect(limpeza).toMatch(/Max-Age=0/i);
    expect(limpeza).toMatch(/Secure/i);
    expect(limpeza).toMatch(/HttpOnly/i);
    expect(limpeza).toMatch(/Path=\//i);
    expect(limpeza).not.toMatch(/Domain/i);
  });

  it("is never cached, and is request-time (connection) so Next does not prerender it", async () => {
    const resposta = await chamar();

    expect(resposta.headers.get("cache-control")).toBe("no-store");
    expect(mocks.connection).toHaveBeenCalledTimes(1);
  });

  it("does nothing else: no body", async () => {
    const resposta = await chamar();

    expect(await resposta.text()).toBe("");
  });

  it.each(["same-origin", "none"])("still ends the session for Sec-Fetch-Site: %s", async (valor) => {
    const resposta = await chamar({ "sec-fetch-site": valor });

    expect(resposta.headers.get("location")).toBe("/entrar?expirou=1");
    expect(resposta.headers.get("set-cookie") ?? "").toMatch(/Max-Age=0/i);
  });

  it.each(["cross-site", "same-site"])(
    "does NOT clear the cookie for Sec-Fetch-Site: %s (forced logout): 303 to /demandas",
    async (valor) => {
      const resposta = await chamar({ "sec-fetch-site": valor, "sec-fetch-mode": "navigate" });

      expect(resposta.status).toBe(303);
      expect(resposta.headers.get("location")).toBe("/demandas");
      expect(resposta.headers.get("set-cookie")).toBeNull();
      expect(resposta.headers.get("cache-control")).toBe("no-store");
    },
  );
});

describe("proxy.ts and /sessao/expirada", () => {
  const cookieValido = () =>
    selar(
      { token: "tok", expiraEmSeg: Math.floor(Date.now() / 1000) + 3600, gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" } },
      SEGREDO_BYTES,
    );
  const pedido = (cookie?: string) =>
    new NextRequest(`${ORIGEM}/sessao/expirada`, {
      headers: cookie === undefined ? {} : { cookie: `${NOME_COOKIE}=${cookie}` },
    });

  it("lets a session the backend refused (cookie still opens locally) reach the handler", () => {
    const resposta = proxy(pedido(cookieValido()));

    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("location")).toBeNull();
  });

  it("a request with no usable cookie ends at the login anyway (the proxy clears it itself)", () => {
    expect(new URL(proxy(pedido()).headers.get("location") ?? "").pathname).toBe("/entrar");
    expect(new URL(proxy(pedido("lixo")).headers.get("location") ?? "").search).toBe("?expirou=1");
  });
});
