import { cleanup, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok } from "@/server/api/falhas";
import type { DemandaResumo, PaginaFila } from "@/server/painel/dominio";

import { FilaDemandas } from "./FilaDemandas";
import { TAMANHO_PAGINA, type ParametrosBrutos } from "./parametros";

const mocks = vi.hoisted(() => ({
  sessaoOuTela: vi.fn(),
  fila: vi.fn(),
  categorias: vi.fn(),
  redirect: vi.fn(),
}));

class Redirecionou extends Error {
  constructor(destino: string) {
    super(`redirect:${destino}`);
  }
}

vi.mock("next/navigation", async (importarOriginal) => ({
  ...(await importarOriginal<typeof import("next/navigation")>()),
  redirect: mocks.redirect,
}));
vi.mock("@/features/shell/sessao-ou-tela", () => ({ sessaoOuTela: mocks.sessaoOuTela }));
vi.mock("./actions", () => ({ buscarDemanda: vi.fn() }));

const CATEGORIAS = [
  { id: 1, codigo: "BURACO", nome: "Buraco" },
  { id: 2, codigo: "ESGOTO", nome: "Esgoto" },
];

function demanda(id: number, extra: Partial<DemandaResumo> = {}): DemandaResumo {
  return {
    id,
    categoria: CATEGORIAS[0]!,
    status: "ABERTA",
    relatos: 3,
    criadoEm: "2026-11-01T15:00:00Z",
    ...extra,
  };
}

function pagina(itens: DemandaResumo[], extra: Partial<PaginaFila> = {}): PaginaFila {
  return {
    itens,
    total: itens.length,
    totaisPorAba: { abertas: 59, encerradas: 12 },
    ...extra,
  };
}

function sessao(suportaBairro = true) {
  return {
    ok: true,
    sessao: {
      gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" },
      modo: "demo",
      repositorio: { suportaBairro, fila: mocks.fila, categorias: mocks.categorias },
    },
  };
}

async function renderizar(params: ParametrosBrutos = {}) {
  render(await FilaDemandas({ searchParams: Promise.resolve(params) }));
}

beforeEach(() => {
  mocks.sessaoOuTela.mockReset().mockResolvedValue(sessao());
  mocks.fila.mockReset().mockResolvedValue(ok(pagina([demanda(7)])));
  mocks.categorias.mockReset().mockResolvedValue(ok(CATEGORIAS));
  mocks.redirect.mockReset().mockImplementation((destino: string) => {
    throw new Redirecionou(destino);
  });
});

describe("FilaDemandas: session", () => {
  it("checks the session once and asks the repository of that session", async () => {
    await renderizar();

    expect(mocks.sessaoOuTela).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Fila de demandas");
    expect(mocks.fila).toHaveBeenCalledTimes(1);
  });

  it("renders the failure screen and calls no repository when the session check fails", async () => {
    mocks.sessaoOuTela.mockResolvedValue({ ok: false, tela: <p role="alert">falha de sessao</p> });

    await renderizar();

    expect(screen.getByRole("alert").textContent).toBe("falha de sessao");
    expect(screen.queryByText("Fila de demandas")).toBeNull();
    expect(mocks.fila).not.toHaveBeenCalled();
    expect(mocks.categorias).not.toHaveBeenCalled();
  });

  it("does not swallow a redirect thrown by the DAL", async () => {
    mocks.sessaoOuTela.mockRejectedValue(new Error("NEXT_REDIRECT"));

    await expect(FilaDemandas({ searchParams: Promise.resolve({}) })).rejects.toThrow("NEXT_REDIRECT");
  });

  it("lets an exception of the repository reach the error boundary", async () => {
    mocks.fila.mockRejectedValue(new Error("boom"));

    await expect(FilaDemandas({ searchParams: Promise.resolve({}) })).rejects.toThrow("boom");
  });
});

describe("FilaDemandas: success", () => {
  it("shows the tabs with their totals, the table and the rows", async () => {
    mocks.fila.mockResolvedValue(ok(pagina([demanda(7), demanda(8)], { total: 2 })));

    await renderizar();

    const abas = screen.getByRole("navigation", { name: "Situação das demandas" });
    expect(within(abas).getByRole("link", { name: /Não encerradas/ }).textContent).toContain("59");
    expect(within(abas).getByRole("link", { name: /Encerradas/ }).textContent).toContain("12");
    expect(screen.getByRole("table", { name: "Demandas" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Abrir demanda 7" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Abrir demanda 8" })).toBeTruthy();
    expect(screen.getByText("2 demandas")).toBeTruthy();
  });

  it("starts the position count at the page offset", async () => {
    mocks.fila.mockResolvedValue(ok(pagina([demanda(7)], { total: 120 })));

    await renderizar({ pagina: "3" });

    const linha = screen.getAllByRole("row")[1]!;
    // C6 (approved): the unfiltered open tab shows the queue rank as an ordinal.
    expect(within(linha).getAllByRole("cell")[0]!.textContent).toBe(`${2 * TAMANHO_PAGINA + 1}º`);
    expect(screen.getByRole("link", { name: "Página 3" }).getAttribute("aria-current")).toBe("page");
  });

  it("uses the page size from the URL for the request and the position count", async () => {
    mocks.fila.mockResolvedValue(ok(pagina([demanda(7)], { total: 120 })));

    await renderizar({ pagina: "3", tamanho: "25" });

    expect(mocks.fila).toHaveBeenCalledWith({ aba: "abertas", pagina: 3, tamanho: 25 });
    const linha = screen.getAllByRole("row")[1]!;
    expect(within(linha).getAllByRole("cell")[0]!.textContent).toBe("51º");
    expect((screen.getByLabelText("Exibir") as HTMLSelectElement).value).toBe("25");
  });

  it("keeps '#' and plain row numbers on the closed tab and when a filter is active", async () => {
    mocks.fila.mockResolvedValue(ok(pagina([demanda(7)], { total: 1 })));

    await renderizar({ aba: "encerradas" });
    expect(screen.getAllByRole("columnheader")[0]!.textContent).toBe("#");
    expect(within(screen.getAllByRole("row")[1]!).getAllByRole("cell")[0]!.textContent).toBe("1");
    cleanup();

    await renderizar({ q: "OBRAS" });
    expect(screen.getAllByRole("columnheader")[0]!.textContent).toBe("#");
  });

  it("asks the repository with the validated state and the fixed page size", async () => {
    await renderizar({ aba: "encerradas", situacao: "RESOLVIDA", categoria: "2", bairro: "Centro", q: "rua", pagina: "2" });

    expect(mocks.fila).toHaveBeenCalledWith({
      aba: "encerradas",
      status: "RESOLVIDA",
      categoriaId: 2,
      bairro: "Centro",
      q: "rua",
      pagina: 2,
      tamanho: TAMANHO_PAGINA,
    });
  });

  it("falls back to the defaults for invalid parameters and never reflects them", async () => {
    await renderizar({ aba: "<script>alert(1)</script>", situacao: "HACK", categoria: "999", pagina: "-5" });

    expect(mocks.fila).toHaveBeenCalledWith({ aba: "abertas", pagina: 1, tamanho: TAMANHO_PAGINA });
    expect(document.body.innerHTML).not.toContain("<script>");
    expect(document.body.textContent).not.toContain("HACK");
  });

  it("renders a hostile q as text, in the field only", async () => {
    mocks.fila.mockResolvedValue(ok(pagina([])));

    await renderizar({ q: '"><img src=x onerror=alert(1)>' });

    expect(document.querySelector("img")).toBeNull();
    const campo = screen.getByRole("searchbox");
    expect((campo as HTMLInputElement).value).toBe('"><img src=x onerror=alert(1)>');
  });

  it("hides the bairro filter when the repository does not back it, and ignores the parameter", async () => {
    mocks.sessaoOuTela.mockResolvedValue(sessao(false));

    await renderizar({ bairro: "Centro" });

    expect(screen.queryByLabelText("Bairro")).toBeNull();
    expect(mocks.fila).toHaveBeenCalledWith({ aba: "abertas", pagina: 1, tamanho: TAMANHO_PAGINA });
  });

  it("shows the bairro filter when the repository backs it", async () => {
    await renderizar();

    expect(screen.getByLabelText("Bairro")).toBeTruthy();
  });

  it.each([true, false])(
    "labels the search with the address in both modes (suportaBairro=%s): the backend searches it too",
    async (suportaBairro) => {
      mocks.sessaoOuTela.mockResolvedValue(sessao(suportaBairro));

      await renderizar();

      const campo = screen.getByRole("searchbox") as HTMLInputElement;
      expect(campo.getAttribute("aria-label")).toBe("Buscar por código, protocolo, número da demanda ou endereço");
      expect(campo.placeholder).toBe("Código, protocolo ou endereço");
    },
  );

  it("keeps working without the category list: no categoria filter, the queue still loads", async () => {
    mocks.categorias.mockResolvedValue(falhou({ tipo: "servidor" }));

    await renderizar({ categoria: "1" });

    expect(screen.queryByLabelText("Categoria")).toBeNull();
    expect(screen.getByRole("table", { name: "Demandas" })).toBeTruthy();
    expect(mocks.fila).toHaveBeenCalledWith({ aba: "abertas", pagina: 1, tamanho: TAMANHO_PAGINA });
  });
});

describe("FilaDemandas: category list failure", () => {
  it("tells the user the category filter is unavailable and that a categoria in the URL was not applied", async () => {
    mocks.categorias.mockResolvedValue(falhou({ tipo: "servidor" }));

    await renderizar({ categoria: "1" });

    expect(screen.getByRole("status").textContent).toBe(
      "O filtro por categoria está indisponível agora e a categoria da URL não foi aplicada.",
    );
  });

  it("without a categoria in the URL the notice only says the filter is unavailable", async () => {
    mocks.categorias.mockResolvedValue(falhou({ tipo: "semConexao" }));

    await renderizar();

    expect(screen.getByRole("status").textContent).toBe("O filtro por categoria está indisponível agora.");
  });

  it("shows no notice when the categories load", async () => {
    await renderizar({ categoria: "1" });

    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("FilaDemandas: expired session on a backend call", () => {
  it("a 401 from the queue shows the way out (link to end the session) instead of a retry", async () => {
    mocks.fila.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await renderizar();

    const alerta = screen.getByRole("alert");
    expect(within(alerta).getByRole("link", { name: "Entrar novamente" }).getAttribute("href")).toBe(
      "/sessao/expirada",
    );
    expect(within(alerta).queryByRole("button", { name: "Tentar novamente" })).toBeNull();
  });

  it("a 401 from the category list does the same and skips the queue call", async () => {
    mocks.categorias.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await renderizar();

    expect(screen.getByRole("link", { name: "Entrar novamente" }).getAttribute("href")).toBe("/sessao/expirada");
    expect(mocks.fila).not.toHaveBeenCalled();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("other failures keep the retry button and have no sign-in link", async () => {
    mocks.fila.mockResolvedValue(falhou({ tipo: "servidor" }));

    await renderizar();

    expect(screen.queryByRole("link", { name: "Entrar novamente" })).toBeNull();
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
  });
});

describe("FilaDemandas: a tracking code in the URL", () => {
  it.each([
    [{ q: "RPR-7K2M-Q9XT" }, "/demandas"],
    // A crafted literal=1 is no escape hatch (A-14).
    [{ q: "STAMP123", literal: "1" }, "/demandas"],
    [{ q: ["rua", "7K3M9QX2"] }, "/demandas"],
    [{ bairro: "RPR.7K3M.9QX2", q: "rua" }, "/demandas?q=rua"],
    [
      { aba: "encerradas", categoria: "2", bairro: "Centro", q: "7K3M/9QX2", pagina: "2" },
      "/demandas?aba=encerradas&categoria=2&bairro=Centro&pagina=2",
    ],
  ])("redirects %j to the clean address before any data call", async (params, destino) => {
    await expect(renderizar(params)).rejects.toThrow(new Redirecionou(destino));

    expect(mocks.categorias).not.toHaveBeenCalled();
    expect(mocks.fila).not.toHaveBeenCalled();
  });

  it("also redirects when the repository does not back the bairro", async () => {
    mocks.sessaoOuTela.mockResolvedValue(sessao(false));

    await expect(renderizar({ bairro: "7K3M9QX2" })).rejects.toThrow(new Redirecionou("/demandas"));
  });

  it("the redirect target renders without redirecting again", async () => {
    await renderizar({ aba: "encerradas", categoria: "2", bairro: "Centro", pagina: "2" });

    expect(mocks.redirect).not.toHaveBeenCalled();
    expect(mocks.fila).toHaveBeenCalledTimes(1);
  });
});

describe("FilaDemandas: empty states", () => {
  beforeEach(() => {
    mocks.fila.mockResolvedValue(ok(pagina([], { total: 0, totaisPorAba: { abertas: 0, encerradas: 0 } })));
  });

  it("says there is no open demanda", async () => {
    await renderizar();

    expect(screen.getByText("Nenhuma demanda não encerrada.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("says there is no closed demanda on the other tab", async () => {
    await renderizar({ aba: "encerradas" });

    expect(screen.getByText("Nenhuma demanda encerrada.")).toBeTruthy();
  });

  it("with filters, says so and offers 'Limpar filtros' that keeps only the tab", async () => {
    await renderizar({ aba: "encerradas", categoria: "2", q: "rua", pagina: "2" });

    expect(screen.getByText("Nenhuma demanda com estes filtros.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Limpar filtros" }).getAttribute("href")).toBe(
      "/demandas?aba=encerradas",
    );
  });

  it("with only a search text, names it and explains what the search covers (C7)", async () => {
    await renderizar({ q: "OBRAS 2026/9999" });

    expect(screen.getByText(/^Nenhuma demanda com “/).textContent).toBe("Nenhuma demanda com “OBRAS 2026/9999”");
    expect(screen.getByText(/protocolo oficial, no número da demanda/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Limpar busca" }).getAttribute("href")).toBe("/demandas");
    expect(screen.queryByText("Nenhuma demanda com estes filtros.")).toBeNull();
  });

  it.each([true, false])(
    "the help text mentions the approximate address in both modes (suportaBairro=%s, C7)",
    async (suportaBairro) => {
      mocks.sessaoOuTela.mockResolvedValue(sessao(suportaBairro));
      await renderizar({ q: "OBRAS 2026/9999" });

      expect(
        screen.getByText(/A busca procura no protocolo oficial, no número da demanda e no endereço aproximado\./),
      ).toBeTruthy();
    },
  );


  it("past the last page, offers a way back to page 1 instead of claiming there is nothing", async () => {
    mocks.fila.mockResolvedValue(ok(pagina([], { total: 10 })));

    await renderizar({ pagina: "9", categoria: "1" });

    expect(screen.getByText("Esta página não tem demandas.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Voltar à primeira página" }).getAttribute("href")).toBe(
      "/demandas?categoria=1",
    );
  });
});

describe("FilaDemandas: error state", () => {
  it("shows an app-owned message with a retry button and no table", async () => {
    mocks.fila.mockResolvedValue(falhou({ tipo: "semConexao" }));

    await renderizar();

    const alerta = screen.getByRole("alert");
    expect(alerta.textContent).toContain("Não foi possível carregar as demandas.");
    expect(alerta.textContent).toContain("Sem conexão com o servidor. Tente novamente.");
    expect(within(alerta).getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("never shows server text carried by a failure", async () => {
    mocks.fila.mockResolvedValue(
      falhou({ tipo: "desconhecida", status: 418, message: "SEGREDO do servidor" } as never),
    );

    await renderizar();

    expect(document.body.textContent).not.toContain("SEGREDO");
    expect(screen.getByRole("alert").textContent).toContain("Não foi possível concluir a ação.");
  });
});
