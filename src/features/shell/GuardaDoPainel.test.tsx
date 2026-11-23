// @vitest-environment node
import { Children, isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GuardaDoPainel } from "./GuardaDoPainel";
import { SairButton } from "./SairButton";
import { Sidebar } from "./Sidebar";
import { TelaAcessoNegado, TelaSessaoIndisponivel } from "./TelasDeFalhaDeSessao";

const mocks = vi.hoisted(() => ({ lerSessaoPainel: vi.fn(), sessaoOuTela: vi.fn() }));

vi.mock("@/server/session/dal", () => ({ lerSessaoPainel: mocks.lerSessaoPainel }));
vi.mock("./sessao-ou-tela", () => ({ sessaoOuTela: mocks.sessaoOuTela }));

beforeEach(() => {
  mocks.lerSessaoPainel.mockReset();
  mocks.sessaoOuTela.mockReset();
  mocks.lerSessaoPainel.mockResolvedValue({ ok: true });
});

/** Every element of a React tree, depth first (elements only; no rendering). */
function elementos(no: ReactNode): ReturnType<typeof Children.toArray> {
  const achados: ReturnType<typeof Children.toArray> = [];
  for (const filho of Children.toArray(no)) {
    achados.push(filho);
    if (isValidElement<{ children?: ReactNode }>(filho)) achados.push(...elementos(filho.props.children));
  }
  return achados;
}

const comTipo = (no: ReactNode, tipo: unknown) =>
  elementos(no).filter((e) => isValidElement(e) && e.type === tipo);

describe("GuardaDoPainel", () => {
  it.each([
    ["acesso negado", <TelaAcessoNegado key="a" />],
    ["sessao indisponivel", <TelaSessaoIndisponivel key="b" />],
  ])("sem sessao (%s) mostra a tela, o Sair e nao a barra lateral nem os filhos", async (_nome, tela) => {
    mocks.sessaoOuTela.mockResolvedValue({ ok: false, tela });

    const resultado = await GuardaDoPainel({ children: <p>conteudo</p> });

    expect(comTipo(resultado, tela.type)).toHaveLength(1);
    expect(comTipo(resultado, SairButton)).toHaveLength(1);
    expect(comTipo(resultado, Sidebar)).toHaveLength(0);
    expect(JSON.stringify(resultado)).not.toContain("conteudo");
  });

  it("com sessao renderiza banner, barra lateral e os filhos", async () => {
    const repositorio = { contadores: vi.fn() };
    mocks.sessaoOuTela.mockResolvedValue({
      ok: true,
      sessao: { gestor: { nome: "Ana", papel: "SERVIDOR_PUBLICO" }, modo: "demo", repositorio },
    });

    const resultado = await GuardaDoPainel({ children: <p>conteudo</p> });

    const [barra] = comTipo(resultado, Sidebar);
    expect(isValidElement<{ gestor: unknown; repositorio: unknown }>(barra)).toBe(true);
    if (!isValidElement<{ gestor: unknown; repositorio: unknown }>(barra)) return;
    expect(barra.props.gestor).toEqual({ nome: "Ana", papel: "SERVIDOR_PUBLICO" });
    expect(barra.props.repositorio).toBe(repositorio);
    expect(JSON.stringify(resultado)).toContain("conteudo");
    expect(JSON.stringify(resultado)).toContain("demo");
  });

  it("so nome e papel chegam a barra lateral: nada alem deles do gestor", async () => {
    mocks.sessaoOuTela.mockResolvedValue({
      ok: true,
      sessao: {
        gestor: { nome: "Ana", papel: "SERVIDOR_PUBLICO", token: "segredo-do-backend" },
        modo: "api",
        repositorio: {},
      },
    });

    const resultado = await GuardaDoPainel({ children: null });

    expect(JSON.stringify(resultado)).not.toContain("segredo-do-backend");
  });

  it("um redirect do DAL passa sem ser capturado", async () => {
    mocks.sessaoOuTela.mockRejectedValue(new Error("NEXT_REDIRECT"));
    await expect(GuardaDoPainel({ children: null })).rejects.toThrow("NEXT_REDIRECT");
  });
});
