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
vi.mock("./FormularioEntrar", () => ({
  FormularioEntrar: (props: { modo: string; estadoInicial?: { mensagem?: string } }) => (
    <div>
      <p>formulario</p>
      <p data-testid="modo">{props.modo}</p>
      <p data-testid="mensagem">{props.estadoInicial?.mensagem ?? "sem mensagem"}</p>
    </div>
  ),
}));

const SEM_SESSAO = { ok: false, falha: { motivo: "semSessao" } };

async function abrir(
  parametros: { expirou?: string | string[]; erro?: string | string[]; espera?: string | string[] } = {},
) {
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

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Entrar");
    expect(screen.getByText("formulario")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows the brand, the subtitle and the product line", async () => {
    await abrir();

    expect(screen.getByText("Repara")).toBeTruthy();
    expect(screen.getByText("Painel da prefeitura")).toBeTruthy();
    expect(screen.getByText("Use a conta institucional cadastrada.")).toBeTruthy();
    expect(document.body.textContent).toContain("Os relatos da cidade, organizados em uma fila só.");
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    expect(document.querySelector("input")).toBeNull();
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

  it("shows the demo banner in demo mode and passes the mode to the form", async () => {
    mocks.obterPainel.mockResolvedValue({ modo: "demo" });

    await abrir();

    expect(screen.getByRole("note").textContent).toBe("Ambiente de demonstração: dados fictícios");
    expect(screen.getByTestId("modo").textContent).toBe("demo");
  });

  it("shows no banner in api mode", async () => {
    await abrir();

    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.getByTestId("modo").textContent).toBe("api");
  });

  it.each([
    ["naoAutorizado", undefined, "Sua conta Google não tem acesso ao painel. Peça a um administrador."],
    ["tenteNovamente", undefined, "Não foi possível concluir a entrada. Tente novamente."],
    ["indisponivel", undefined, "Não foi possível entrar agora. Tente em instantes."],
    ["limite", "120", "Muitas tentativas. Tente de novo em 2 min."],
    ["limite", undefined, "Muitas tentativas. Tente de novo em alguns minutos."],
  ])("?erro=%s&espera=%s becomes an app-owned message", async (erro, espera, mensagem) => {
    await abrir({ erro, ...(espera === undefined ? {} : { espera }) });

    expect(screen.getByTestId("mensagem").textContent).toBe(mensagem);
  });

  it.each([
    [{ erro: "access_denied" }],
    [{ erro: "<script>alert(1)</script>" }],
    [{ erro: "GESTOR_NAO_AUTORIZADO" }],
    [{ erro: "credenciais" }],
    [{ erro: "validacao" }],
    [{ erro: "" }],
    [{}],
  ])("ignores an erro outside the closed set (%j) and never echoes it", async (parametros) => {
    await abrir(parametros);

    expect(screen.getByTestId("mensagem").textContent).toBe("sem mensagem");
    expect(document.body.textContent).not.toContain("access_denied");
    expect(document.body.textContent).not.toContain("alert(1)");
  });

  it("ignores a non numeric or huge espera", async () => {
    await abrir({ erro: "limite", espera: "abc" });
    expect(screen.getByTestId("mensagem").textContent).toBe("Muitas tentativas. Tente de novo em alguns minutos.");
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
