// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConfigInvalidaError } from "@/server/config";

import { descreverErroDeConfiguracao } from "./erro-configuracao";
import { criarPainel, obterPainel, reiniciarPainelParaTeste } from "./repositorio";

// Spy over the real demo factory: proves when the demo is (not) loaded (AC-2).
// The test never imports the demo itself (lint), it only mocks the module id.
const demo = vi.hoisted(() => ({ criarPainelDemo: vi.fn() }));
vi.mock("@/server/demo", async (importarOriginal) => {
  const real = await importarOriginal<{ criarPainelDemo: () => unknown }>();
  demo.criarPainelDemo.mockImplementation(real.criarPainelDemo);
  return { ...real, criarPainelDemo: demo.criarPainelDemo };
});

const SEGREDO = Buffer.alloc(32, 7).toString("base64");
const BASE = "https://backend.example.test";

// No test of this file may reach the network.
const fetchFalso = vi.fn();

beforeEach(() => {
  demo.criarPainelDemo.mockClear();
  fetchFalso.mockReset().mockImplementation(async () => new Response(null, { status: 500 }));
  vi.stubGlobal("fetch", fetchFalso);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("criarPainel", () => {
  it("usa o repositorio demo em modo demo fora de producao", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const painel = await criarPainel({ modo: "demo" });
    expect(painel.modo).toBe("demo");
    expect(demo.criarPainelDemo).toHaveBeenCalledTimes(1);
  });

  it("recusa demo em producao sem carregar o demo (AC-2)", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(criarPainel({ modo: "demo" })).rejects.toBeInstanceOf(ConfigInvalidaError);
    expect(demo.criarPainelDemo).toHaveBeenCalledTimes(0);
  });

  it.each(["development", "production"])(
    "em modo api (%s) monta o painel HTTP sem tocar o demo nem chamar o backend",
    async (nodeEnv) => {
      vi.stubEnv("NODE_ENV", nodeEnv);
      const painel = await criarPainel({ modo: "api", apiBaseUrl: BASE });
      expect(painel.modo).toBe("api");
      painel.repositorioPara("token");
      painel.administracaoPara("token");
      expect(demo.criarPainelDemo).toHaveBeenCalledTimes(0);
      expect(fetchFalso).not.toHaveBeenCalled();
    },
  );

  it("em modo api usa o endereco e a chave de IP da configuracao", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const chaveIp = "chave-de-teste-0123456789-abcdefghijkl";
    const painel = await criarPainel({ modo: "api", apiBaseUrl: BASE, chaveIp });

    await painel.autenticacao.entrarComSenha({ email: "a@b.test", senha: "senha" }, "203.0.113.7");

    expect(fetchFalso).toHaveBeenCalledTimes(1);
    expect(fetchFalso.mock.calls[0]?.[0]).toBe(`${BASE}/gestor/sessao/senha`);
    expect(fetchFalso.mock.calls[0]?.[1]?.headers).toMatchObject({
      "X-Repara-Cliente-Ip": "203.0.113.7",
      "X-Repara-Painel-Chave": chaveIp,
    });
  });

  it.each([
    ["development", undefined],
    ["production", undefined],
    ["development", ""],
  ])(
    "em modo api (%s) sem endereco do backend (%j) e ConfigInvalidaError que nomeia a variavel",
    async (nodeEnv, apiBaseUrl) => {
      vi.stubEnv("NODE_ENV", nodeEnv);
      const erro = await criarPainel({ modo: "api", apiBaseUrl }).catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(ConfigInvalidaError);
      expect(descreverErroDeConfiguracao(erro)?.detalhes.map((d) => d.variavel)).toEqual([
        "REPARA_API_BASE_URL",
      ]);
      expect(demo.criarPainelDemo).toHaveBeenCalledTimes(0);
      expect(fetchFalso).not.toHaveBeenCalled();
    },
  );
});

describe("obterPainel", () => {
  const antes = { ...process.env };
  afterEach(() => {
    for (const k of Object.keys(process.env)) delete process.env[k];
    Object.assign(process.env, antes);
    reiniciarPainelParaTeste();
  });

  it("le PAINEL_MODO do ambiente e reaproveita a instancia", async () => {
    vi.stubEnv("NODE_ENV", "development");
    process.env.PAINEL_MODO = "demo";
    process.env.PAINEL_SESSION_SECRET = SEGREDO;
    const a = await obterPainel();
    const b = await obterPainel();
    expect(a.modo).toBe("demo");
    expect(b).toBe(a);
    expect(demo.criarPainelDemo).toHaveBeenCalledTimes(1);
  });

  it("a instancia sobrevive a reavaliacao do modulo (HMR)", async () => {
    vi.stubEnv("NODE_ENV", "development");
    process.env.PAINEL_MODO = "demo";
    process.env.PAINEL_SESSION_SECRET = SEGREDO;
    const a = await obterPainel();
    vi.resetModules();
    const outraCopia = await import("./repositorio");
    expect(outraCopia.obterPainel).not.toBe(obterPainel);
    expect(await outraCopia.obterPainel()).toBe(a);
  });

  it("rejeita com ConfigInvalidaError quando o ambiente e invalido e tenta de novo depois", async () => {
    vi.stubEnv("NODE_ENV", "development");
    delete process.env.PAINEL_SESSION_SECRET;
    process.env.PAINEL_MODO = "demo";
    await expect(obterPainel()).rejects.toBeInstanceOf(ConfigInvalidaError);
    process.env.PAINEL_SESSION_SECRET = SEGREDO;
    await expect(obterPainel()).resolves.toMatchObject({ modo: "demo" });
  });

  it("producao com PAINEL_MODO=demo e recusada e nunca carrega o demo", async () => {
    vi.stubEnv("NODE_ENV", "production");
    process.env.PAINEL_MODO = "demo";
    process.env.PAINEL_SESSION_SECRET = SEGREDO;
    await expect(obterPainel()).rejects.toBeInstanceOf(ConfigInvalidaError);
    expect(demo.criarPainelDemo).toHaveBeenCalledTimes(0);
  });

  it.each(["development", "production"])(
    "modo api (%s) entrega o painel HTTP, reaproveita a instancia e nao carrega o demo",
    async (nodeEnv) => {
      vi.stubEnv("NODE_ENV", nodeEnv);
      process.env.PAINEL_MODO = "api";
      process.env.REPARA_API_BASE_URL = BASE;
      process.env.PAINEL_SESSION_SECRET = SEGREDO;
      const a = await obterPainel();
      expect(a.modo).toBe("api");
      expect(await obterPainel()).toBe(a);
      expect(demo.criarPainelDemo).toHaveBeenCalledTimes(0);
    },
  );
});

describe("descreverErroDeConfiguracao", () => {
  it("descreve ConfigInvalidaError so com nomes de variaveis e texto proprio", () => {
    const d = descreverErroDeConfiguracao(
      new ConfigInvalidaError([{ variavel: "PAINEL_MODO", mensagem: "Use api ou demo." }]),
    );
    expect(d).toMatchObject({
      tipo: "configInvalida",
      titulo: "Configuração inválida",
      detalhes: [{ variavel: "PAINEL_MODO", mensagem: "Use api ou demo." }],
    });
  });

  it("devolve undefined para qualquer outro erro", () => {
    expect(descreverErroDeConfiguracao(new Error("boom"))).toBeUndefined();
    expect(descreverErroDeConfiguracao("texto")).toBeUndefined();
  });
});
