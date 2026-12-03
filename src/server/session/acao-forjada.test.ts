// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { falhou } from "@/server/api/falhas";
import type { Painel } from "@/server/painel/portas";
import { proxy } from "@/proxy";

import { executarComSessao, getGestorAtual } from "./dal";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(`redirect:${destino}`);
  }
}

const mocks = vi.hoisted(() => ({
  jar: new Map<string, string>(),
  obterPainel: vi.fn(),
  connection: vi.fn(async () => undefined),
}));

// The DAL awaits `connection()`, which throws outside a Next request.
vi.mock("next/server", async (importarOriginal) => {
  const real = await importarOriginal<typeof import("next/server")>();
  return { ...real, connection: mocks.connection };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (nome: string) => {
      const valor = mocks.jar.get(nome);
      return valor === undefined ? undefined : { name: nome, value: valor };
    },
    set: vi.fn(),
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (destino: string): never => {
    throw new Redirecionou(destino);
  },
}));

vi.mock("@/server/painel/repositorio", async (importarOriginal) => {
  const real = await importarOriginal<typeof import("@/server/painel/repositorio")>();
  return { ...real, obterPainel: mocks.obterPainel };
});

const gestorAtual = vi.fn();
const ambienteAntes = { ...process.env };

beforeEach(() => {
  mocks.jar.clear();
  gestorAtual.mockReset();
  mocks.connection.mockReset().mockImplementation(async () => undefined);
  mocks.obterPainel.mockReset();
  mocks.obterPainel.mockResolvedValue({
    modo: "demo",
    autenticacao: { entrar: vi.fn(), encerrar: vi.fn(), gestorAtual },
    repositorioPara: vi.fn(),
  } as unknown as Painel);
  vi.stubEnv("NODE_ENV", "development");
  process.env.PAINEL_MODO = "demo";
  process.env.PAINEL_SESSION_SECRET = Buffer.from(new Uint8Array(32).fill(5)).toString("base64");
});

afterEach(() => {
  vi.unstubAllEnvs();
  for (const k of Object.keys(process.env)) delete process.env[k];
  Object.assign(process.env, ambienteAntes);
});

describe("header next-action forjado, sem cookie", () => {
  const forjada = () =>
    new NextRequest("https://painel.exemplo.test/demandas", {
      method: "POST",
      headers: { "next-action": "forjado" },
    });

  it("o proxy deixa passar (so otimista), mas a pagina protegida chama o DAL e vai para /entrar", async () => {
    const resposta = proxy(forjada());
    expect(resposta.status).toBe(200);
    expect(resposta.headers.get("location")).toBeNull();

    // what the page does next: the DAL decides, with no cookie and no backend call
    const erro = await getGestorAtual().catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(Redirecionou);
    expect(erro).toHaveProperty("destino", "/entrar");
    expect(gestorAtual).not.toHaveBeenCalled();
  });

  it("uma Server Action alcancada assim nega: naoAutenticado e a funcao nunca roda", async () => {
    const fn = vi.fn();
    expect(await executarComSessao(fn)).toEqual(falhou({ tipo: "naoAutenticado" }));
    expect(fn).not.toHaveBeenCalled();
    expect(gestorAtual).not.toHaveBeenCalled();
  });
});
