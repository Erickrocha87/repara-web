// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConfigInvalidaError } from "@/server/config";

import { descreverErroDeConfiguracao } from "./erro-configuracao";
import {
  AdaptadorIndisponivelError,
  criarPainel,
  obterPainel,
  reiniciarPainelParaTeste,
} from "./repositorio";

// Spy over the real demo factory: proves when the demo is (not) loaded (AC-2).
// The test never imports the demo itself (lint), it only mocks the module id.
const demo = vi.hoisted(() => ({ criarPainelDemo: vi.fn() }));
vi.mock("@/server/demo", async (importarOriginal) => {
  const real = await importarOriginal<{ criarPainelDemo: () => unknown }>();
  demo.criarPainelDemo.mockImplementation(real.criarPainelDemo);
  return { ...real, criarPainelDemo: demo.criarPainelDemo };
});

const SEGREDO = Buffer.alloc(32, 7).toString("base64");

beforeEach(() => {
  demo.criarPainelDemo.mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("criarPainel", () => {
  it("usa o repositorio demo em modo demo fora de producao", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const painel = await criarPainel({ modo: "demo" });
    expect(painel.modo).toBe("demo");
    expect(painel.credenciaisDemo).toBeDefined();
    expect(demo.criarPainelDemo).toHaveBeenCalledTimes(1);
  });

  it("recusa demo em producao sem carregar o demo (AC-2)", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await expect(criarPainel({ modo: "demo" })).rejects.toBeInstanceOf(ConfigInvalidaError);
    expect(demo.criarPainelDemo).toHaveBeenCalledTimes(0);
  });

  it.each(["development", "production"])(
    "em modo api (%s) nao toca o demo e avisa que o adaptador HTTP nao existe",
    async (nodeEnv) => {
      vi.stubEnv("NODE_ENV", nodeEnv);
      await expect(criarPainel({ modo: "api" })).rejects.toBeInstanceOf(
        AdaptadorIndisponivelError,
      );
      expect(demo.criarPainelDemo).toHaveBeenCalledTimes(0);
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

  it("modo api nao carrega o demo e rejeita com AdaptadorIndisponivelError", async () => {
    vi.stubEnv("NODE_ENV", "development");
    process.env.PAINEL_MODO = "api";
    process.env.REPARA_API_BASE_URL = "https://backend.example.test";
    process.env.PAINEL_SESSION_SECRET = SEGREDO;
    await expect(obterPainel()).rejects.toBeInstanceOf(AdaptadorIndisponivelError);
    expect(demo.criarPainelDemo).toHaveBeenCalledTimes(0);
  });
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

  it("descreve AdaptadorIndisponivelError em pt-BR sem detalhes", () => {
    const d = descreverErroDeConfiguracao(new AdaptadorIndisponivelError());
    expect(d?.tipo).toBe("adaptadorIndisponivel");
    expect(d?.mensagem).toContain("backend");
    expect(d?.detalhes).toEqual([]);
  });

  it("devolve undefined para qualquer outro erro", () => {
    expect(descreverErroDeConfiguracao(new Error("boom"))).toBeUndefined();
    expect(descreverErroDeConfiguracao("texto")).toBeUndefined();
  });
});
