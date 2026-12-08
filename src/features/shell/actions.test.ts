import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok } from "@/server/api/falhas";

import { lerContadoresDoMenu } from "./actions";

const mocks = vi.hoisted(() => ({
  executarComSessao: vi.fn(),
  contadores: vi.fn(),
  rethrow: vi.fn(),
}));

vi.mock("@/server/session/dal", () => ({ executarComSessao: mocks.executarComSessao }));
vi.mock("next/navigation", () => ({ unstable_rethrow: mocks.rethrow }));

beforeEach(() => {
  mocks.contadores.mockReset().mockResolvedValue(ok({ demandasNaoEncerradas: 5, revisoes: 2 }));
  mocks.rethrow.mockReset();
  mocks.executarComSessao
    .mockReset()
    .mockImplementation((fn: (s: unknown) => unknown) => fn({ repositorio: { contadores: mocks.contadores } }));
});

describe("lerContadoresDoMenu", () => {
  it("reads the counters through the session DAL", async () => {
    expect(await lerContadoresDoMenu()).toEqual({ demandasNaoEncerradas: 5, revisoes: 2 });
    expect(mocks.executarComSessao).toHaveBeenCalledTimes(1);
  });

  it("is undefined on a failure, never its text", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    expect(await lerContadoresDoMenu()).toBeUndefined();
  });

  it("is undefined on a throw, after letting framework control flow through", async () => {
    const erro = new Error("rede");
    mocks.executarComSessao.mockRejectedValue(erro);

    expect(await lerContadoresDoMenu()).toBeUndefined();
    expect(mocks.rethrow).toHaveBeenCalledWith(erro);
  });
});
