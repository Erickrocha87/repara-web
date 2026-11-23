import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TelaEntrar } from "./TelaEntrar";

const mocks = vi.hoisted(() => ({
  lerSessaoPainel: vi.fn(),
  obterPainel: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/server/session/dal", () => ({ lerSessaoPainel: mocks.lerSessaoPainel }));
vi.mock("@/server/painel/repositorio", () => ({ obterPainel: mocks.obterPainel }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("./FormularioEntrar", () => ({ FormularioEntrar: () => <p>formulario</p> }));

const SEM_SESSAO = { ok: false, falha: { motivo: "semSessao" } };

async function abrir(parametros: { expirou?: string | string[] } = {}) {
  render(await TelaEntrar({ searchParams: Promise.resolve(parametros) }));
}

beforeEach(() => {
  mocks.lerSessaoPainel.mockReset().mockResolvedValue(SEM_SESSAO);
  mocks.obterPainel.mockReset().mockResolvedValue({ modo: "api" });
  mocks.redirect.mockReset().mockImplementation(() => {
    throw new Error("NEXT_REDIRECT");
  });
});

describe("TelaEntrar", () => {
  it("renders the heading and the form without a session", async () => {
    await abrir();

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Entrar no painel");
    expect(screen.getByText("formulario")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("redirects a valid session to /demandas and renders nothing", async () => {
    mocks.lerSessaoPainel.mockResolvedValue({ ok: true, sessao: {} });

    await expect(TelaEntrar({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/demandas");
    expect(mocks.obterPainel).not.toHaveBeenCalled();
  });

  it("shows the expired-session notice for ?expirou=1", async () => {
    await abrir({ expirou: "1" });

    expect(screen.getByRole("status").textContent).toBe("Sua sessão expirou. Entre novamente.");
  });

  it.each([["0"], ["abc"], [undefined]])("does not show the notice for expirou=%s", async (valor) => {
    await abrir({ expirou: valor });

    expect(screen.queryByRole("status")).toBeNull();
  });

  it("uses the first value when expirou is repeated", async () => {
    await abrir({ expirou: ["1", "0"] });

    expect(screen.getByRole("status")).toBeTruthy();
  });

  it("shows the demo banner and the credentials hint in demo mode", async () => {
    mocks.obterPainel.mockResolvedValue({
      modo: "demo",
      credenciaisDemo: { email: "gestor@demo.test", senha: "demo-senha" },
    });

    await abrir();

    expect(screen.getByRole("note").textContent).toBe("Ambiente de demonstração: dados fictícios");
    expect(screen.getByText("gestor@demo.test")).toBeTruthy();
    expect(screen.getByText("demo-senha")).toBeTruthy();
  });

  it("shows no banner and no hint in api mode", async () => {
    await abrir();

    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.queryByText(/Demonstração:/)).toBeNull();
  });

  it("shows no hint in api mode even if credentials were present", async () => {
    mocks.obterPainel.mockResolvedValue({
      modo: "api",
      credenciaisDemo: { email: "x@y.test", senha: "segredo" },
    });

    await abrir();

    expect(screen.queryByText("segredo")).toBeNull();
  });

  it("renders the configuration error page and no form", async () => {
    mocks.lerSessaoPainel.mockResolvedValue({
      ok: false,
      falha: {
        motivo: "configuracao",
        erro: { titulo: "Configuração inválida", mensagem: "Corrija.", detalhes: [] },
      },
    });

    await abrir();

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Configuração inválida");
    expect(screen.queryByText("formulario")).toBeNull();
    expect(mocks.obterPainel).not.toHaveBeenCalled();
  });

  it("still shows the form when the session check could not reach the backend", async () => {
    mocks.lerSessaoPainel.mockResolvedValue({
      ok: false,
      falha: { motivo: "indisponivel", falha: { tipo: "servidor" } },
    });

    await abrir();

    expect(screen.getByText("formulario")).toBeTruthy();
  });
});
