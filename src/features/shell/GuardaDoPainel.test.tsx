// @vitest-environment node
import { isValidElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GuardaDoPainel } from "./GuardaDoPainel";
import { TelaAcessoNegado } from "./TelasDeFalhaDeSessao";

const mocks = vi.hoisted(() => ({ lerSessaoPainel: vi.fn(), sessaoOuTela: vi.fn() }));

vi.mock("@/server/session/dal", () => ({ lerSessaoPainel: mocks.lerSessaoPainel }));
vi.mock("./sessao-ou-tela", () => ({ sessaoOuTela: mocks.sessaoOuTela }));

beforeEach(() => {
  mocks.lerSessaoPainel.mockReset();
  mocks.sessaoOuTela.mockReset();
  mocks.lerSessaoPainel.mockResolvedValue({ ok: true });
});

describe("GuardaDoPainel", () => {
  it("sem permissao renderiza a tela de acesso negado e nao os filhos", async () => {
    const tela = <TelaAcessoNegado />;
    mocks.sessaoOuTela.mockResolvedValue({ ok: false, tela });
    const resultado = await GuardaDoPainel({ children: <p>conteudo</p> });
    expect(resultado).toBe(tela);
  });

  it("com sessao renderiza o banner e os filhos", async () => {
    mocks.sessaoOuTela.mockResolvedValue({ ok: true, sessao: { modo: "demo" } });
    const filhos = <p>conteudo</p>;
    const resultado = await GuardaDoPainel({ children: filhos });
    expect(isValidElement(resultado)).toBe(true);
    expect(JSON.stringify(resultado)).toContain("conteudo");
  });

  it("um redirect do DAL passa sem ser capturado", async () => {
    mocks.sessaoOuTela.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(GuardaDoPainel({ children: null })).rejects.toThrow("NEXT_REDIRECT");
  });
});
