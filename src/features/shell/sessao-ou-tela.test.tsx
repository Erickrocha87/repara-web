// @vitest-environment node
import { redirect } from "next/navigation";
import { isValidElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AcessoNegadoError, SessaoIndisponivelError } from "@/server/session/dal";

import { sessaoOuTela } from "./sessao-ou-tela";
import { TelaAcessoNegado, TelaSessaoIndisponivel } from "./TelasDeFalhaDeSessao";

const mocks = vi.hoisted(() => ({ getGestorAtual: vi.fn() }));

vi.mock("@/server/session/dal", async (importarOriginal) => {
  const real = await importarOriginal<typeof import("@/server/session/dal")>();
  return { ...real, getGestorAtual: mocks.getGestorAtual };
});

beforeEach(() => {
  mocks.getGestorAtual.mockReset();
});

describe("sessaoOuTela", () => {
  it("devolve a sessao quando o DAL confirma", async () => {
    const sessao = { gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" }, modo: "demo" };
    mocks.getGestorAtual.mockResolvedValue(sessao);
    expect(await sessaoOuTela()).toEqual({ ok: true, sessao });
  });

  it("AcessoNegadoError vira a tela de acesso negado (sem relancar)", async () => {
    mocks.getGestorAtual.mockRejectedValue(new AcessoNegadoError());
    const r = await sessaoOuTela();
    expect(r.ok).toBe(false);
    if (r.ok || !isValidElement(r.tela)) throw new Error("esperava uma tela");
    expect(r.tela.type).toBe(TelaAcessoNegado);
  });

  it("SessaoIndisponivelError vira a tela de sessao indisponivel", async () => {
    mocks.getGestorAtual.mockRejectedValue(new SessaoIndisponivelError("semConexao"));
    const r = await sessaoOuTela();
    expect(r.ok).toBe(false);
    if (r.ok || !isValidElement(r.tela)) throw new Error("esperava uma tela");
    expect(r.tela.type).toBe(TelaSessaoIndisponivel);
  });

  it("nao engole o redirect do Next", async () => {
    mocks.getGestorAtual.mockImplementation(async () => redirect("/entrar"));
    const erro = await sessaoOuTela().catch((e: unknown) => e);
    expect(erro).toHaveProperty("digest", expect.stringContaining("NEXT_REDIRECT"));
  });

  it("relanca qualquer outro erro", async () => {
    mocks.getGestorAtual.mockRejectedValue(new Error("boom"));
    await expect(sessaoOuTela()).rejects.toThrow("boom");
  });
});
