import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Notificacoes } from "@/ui/Notificacoes";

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
  // With the root layout's toaster, as on the page.
  const tela = await TelaEntrar({ searchParams: Promise.resolve(parametros) });
  render(
    <>
      <Notificacoes />
      {tela}
    </>,
  );
}

/** Gives a toast time to show, to prove none did. */
function umInstante() {
  return new Promise((resolve) => setTimeout(resolve, 30));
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
    // Owner decision (2026-12-04): the logo stands alone on the Entrar screen, no agency label.
    expect(screen.queryByText("Painel da prefeitura")).toBeNull();
    expect(screen.getByText("Use a conta institucional cadastrada.")).toBeTruthy();
    expect(document.body.textContent).toContain("Os relatos da cidade, em uma fila só.");
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    expect(document.querySelector("input")).toBeNull();
  });

  it("puts the positive logo above the heading, in the form column", async () => {
    await abrir();

    const marca = document.querySelector('svg[data-variante="padrao"]');
    expect(marca).not.toBeNull();
    expect(document.querySelector('svg[data-variante="invertida"]')).toBeNull();
    const titulo = screen.getByRole("heading", { level: 1 });
    // The logo precedes "Entrar" in document order and shares its column.
    expect(marca?.compareDocumentPosition(titulo) ?? 0).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(marca?.closest("div.order-1")).toBe(titulo.closest("div.order-1"));
  });

  it("shows the app's illustrated map as decoration only", async () => {
    await abrir();

    const mapa = screen.getByTestId("mapa-da-entrada");
    expect(mapa.getAttribute("aria-hidden")).toBe("true");
    expect(mapa.textContent).toContain("Av. Ipiranga");
    expect(mapa.querySelectorAll("a, button, input, [tabindex]")).toHaveLength(0);
    // Regression: colors as `var()` in SVG attributes painted the map black (Tailwind 4 drops
    // theme variables no class uses). They must come from `fill-*`/`stroke-*` classes.
    expect(mapa.querySelectorAll('[fill^="var("], [stroke^="var("]')).toHaveLength(0);
    expect(mapa.querySelector("rect.fill-mapa-fundo")).not.toBeNull();
    // Hidden from assistive tech: the accessible tree keeps only the one heading.
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("redirects a valid session to /demandas and renders nothing", async () => {
    mocks.lerSessaoPainel.mockResolvedValue({ ok: true, sessao: {} });

    await expect(TelaEntrar({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT",
    );
    expect(mocks.redirect).toHaveBeenCalledWith("/demandas");
    expect(mocks.obterPainel).not.toHaveBeenCalled();
  });

  it("shows a red toast for ?expirou=1 and drops expirou from the address", async () => {
    window.history.replaceState(null, "", "/entrar?expirou=1&erro=limite");
    await abrir({ expirou: "1" });

    const titulo = await screen.findByText("Sua sessão expirou");
    expect(titulo.closest("[data-sonner-toast]")?.className).toContain("bg-erro");
    expect(screen.getByText("Entre novamente.")).toBeTruthy();
    // Owner decision (2026-12-04): a toast instead of the inline line under the heading.
    expect(screen.queryByText("Sua sessão expirou. Entre novamente.")).toBeNull();
    expect(window.location.pathname + window.location.search).toBe("/entrar?erro=limite");
  });

  it.each([["0"], ["abc"], [undefined]])("does not show the notice for expirou=%s", async (valor) => {
    await abrir({ expirou: valor });
    await umInstante();

    expect(screen.queryByText("Sua sessão expirou")).toBeNull();
  });

  it("uses the first value when expirou is repeated", async () => {
    await abrir({ expirou: ["1", "0"] });

    expect(await screen.findByText("Sua sessão expirou")).toBeTruthy();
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
    [{ erro: "access_denied" }],
    [{ erro: "<script>alert(1)</script>" }],
    [{ erro: "GESTOR_NAO_AUTORIZADO" }],
    // the old causes of the removed Google sign-in are ignored too (ADR-021)
    [{ erro: "naoAutorizado" }],
    [{ erro: "limite", espera: "120" }],
    [{ erro: "credenciais" }],
    [{ erro: "validacao" }],
    [{ erro: "" }],
    [{}],
  ])("ignores any erro in the URL (%j) and never echoes it", async (parametros) => {
    await abrir(parametros);

    expect(screen.getByTestId("mensagem").textContent).toBe("sem mensagem");
    expect(document.body.textContent).not.toContain("access_denied");
    expect(document.body.textContent).not.toContain("alert(1)");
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
