import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Ocorrencia } from "@/server/painel/dominio";

import { ListaOcorrencias } from "./ListaOcorrencias";

const navegacao = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => navegacao }));

vi.mock("./ocorrencia/actions", () => ({
  separarOcorrencia: vi.fn(),
  corrigirCategoriaOcorrencia: vi.fn(),
}));

function ocorrencia(id: number): Ocorrencia {
  return {
    id,
    criadoEm: "2026-11-01T15:05:00Z",
    descricao: `Relato ${id}`,
    distanciaMetros: 5,
    identificada: false,
    origem: "AUTOMATICA",
    imagens: [],
  };
}

const itens = (n: number) => Array.from({ length: n }, (_, i) => ocorrencia(i + 1));

describe("ListaOcorrencias", () => {
  it("lists the occurrences in the order given", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: [ocorrencia(3), ocorrencia(2)], total: 2 }} />);

    expect(screen.getAllByRole("article").map((a) => a.textContent)).toEqual([
      expect.stringContaining("Relato 3"),
      expect.stringContaining("Relato 2"),
    ]);
    expect(screen.queryByRole("navigation", { name: "Paginação" })).toBeNull();
  });

  it("when everything fits in 10, shows neither pages nor the size selector", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(10), total: 10 }} />);

    expect(screen.queryByRole("navigation", { name: "Paginação" })).toBeNull();
    expect(screen.queryByRole("form", { name: "Itens por página" })).toBeNull();
  });

  it("pages of 10: the range shown and numbered links that land on the list", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(10), total: 22 }} numeroPagina={2} />);

    expect(screen.getByText(/de 22/).textContent).toBe("11–20 de 22");
    expect(screen.getByRole("navigation", { name: "Paginação" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Página 2" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Página 1" }).getAttribute("href")).toBe("/demandas/7#ocorrencias");
    expect(screen.getByRole("link", { name: "Página 3" }).getAttribute("href")).toBe("/demandas/7?pagina=3#ocorrencias");
    expect(screen.getByRole("link", { name: /Anterior/ }).getAttribute("href")).toBe("/demandas/7#ocorrencias");
    expect(screen.getByRole("link", { name: /Próxima/ }).getAttribute("href")).toBe("/demandas/7?pagina=3#ocorrencias");
    expect(document.getElementById("ocorrencias")).toBeTruthy();
  });

  it("offers 'Exibir [10|25|50] por página', a GET form to the demanda that starts on page 1", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(10), total: 22 }} numeroPagina={2} />);

    const form = screen.getByRole("form", { name: "Itens por página" });
    expect(form.getAttribute("method")).toBe("get");
    expect(form.getAttribute("action")).toBe("/demandas/7#ocorrencias");
    const seletor = screen.getByLabelText("Exibir") as HTMLSelectElement;
    expect(seletor.name).toBe("tamanho");
    expect(seletor.value).toBe("10");
    expect([...seletor.options].map((o) => o.value)).toEqual(["10", "25", "50"]);
    // No hidden `pagina`: a new size starts on page 1.
    expect(form.querySelector('input[name="pagina"]')).toBeNull();
  });

  it("choosing a size navigates inside the app to page 1 of it, landing on the list", () => {
    navegacao.push.mockClear();
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(10), total: 22 }} numeroPagina={2} />);

    fireEvent.change(screen.getByLabelText("Exibir"), { target: { value: "25" } });
    expect(navegacao.push).toHaveBeenCalledWith("/demandas/7?tamanho=25#ocorrencias");

    fireEvent.change(screen.getByLabelText("Exibir"), { target: { value: "10" } });
    expect(navegacao.push).toHaveBeenLastCalledWith("/demandas/7#ocorrencias");
  });

  it("with a larger size, the range and the links follow it", () => {
    render(
      <ListaOcorrencias demandaId={7} pagina={{ itens: itens(25), total: 60 }} numeroPagina={2} tamanho={25} />,
    );

    expect(screen.getByText(/de 60/).textContent).toBe("26–50 de 60");
    expect((screen.getByLabelText("Exibir") as HTMLSelectElement).value).toBe("25");
    expect(screen.getByRole("link", { name: "Página 3" }).getAttribute("href")).toBe(
      "/demandas/7?tamanho=25&pagina=3#ocorrencias",
    );
  });

  it("all on one page but more than 10: the selector stays, without page links", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(22), total: 22 }} tamanho={25} />);

    expect(screen.getByRole("form", { name: "Itens por página" })).toBeTruthy();
    expect(screen.getByText(/de 22/).textContent).toBe("1–22 de 22");
    expect(screen.queryByRole("navigation", { name: "Paginação" })).toBeNull();
  });

  it("the last page shows its partial range and no 'Próxima' link", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(2), total: 22 }} numeroPagina={3} />);

    expect(screen.getByText(/de 22/).textContent).toBe("21–22 de 22");
    expect(screen.queryByRole("link", { name: /Próxima/ })).toBeNull();
  });

  it("shows no per-occurrence action without the actions context", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(2), total: 2 }} />);

    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows no notice before any action succeeded", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(2), total: 2 }} />);

    // The notice group is named by its message.
    expect(screen.queryByRole("group", { name: /Ocorrência separada|Categoria corrigida/ })).toBeNull();
  });

  it("shows an empty state when there is nothing to list", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: [], total: 0 }} />);

    expect(screen.getByText("Nenhuma ocorrência para mostrar.")).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
  });
});
