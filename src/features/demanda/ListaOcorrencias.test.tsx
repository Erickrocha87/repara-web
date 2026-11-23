import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Ocorrencia } from "@/server/painel/dominio";

import { ListaOcorrencias } from "./ListaOcorrencias";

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
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: [ocorrencia(3), ocorrencia(2)], total: 2 }} paginasVisiveis={1} />);

    expect(screen.getAllByRole("article").map((a) => a.textContent)).toEqual([
      expect.stringContaining("Relato 3"),
      expect.stringContaining("Relato 2"),
    ]);
    expect(screen.queryByRole("link", { name: /Mostrar mais/ })).toBeNull();
  });

  it("offers 'Mostrar mais N ocorrências' with the next page count and N capped at 10", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(10), total: 35 }} paginasVisiveis={1} />);

    const link = screen.getByRole("link", { name: "Mostrar mais 10 ocorrências" });
    expect(link.getAttribute("href")).toBe("/demandas/7?mais=2");
  });

  it("says how many remain when fewer than 10 do, in the singular too", () => {
    const { rerender } = render(
      <ListaOcorrencias demandaId={7} pagina={{ itens: itens(10), total: 13 }} paginasVisiveis={1} />,
    );
    expect(screen.getByRole("link", { name: "Mostrar mais 3 ocorrências" })).toBeTruthy();

    rerender(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(10), total: 11 }} paginasVisiveis={1} />);
    expect(screen.getByRole("link", { name: "Mostrar mais 1 ocorrência" })).toBeTruthy();
  });

  it("at the cap, stops offering more and says how many are shown", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(100), total: 120 }} paginasVisiveis={10} />);

    expect(screen.queryByRole("link", { name: /Mostrar mais/ })).toBeNull();
    expect(screen.getByText("Mostrando as 100 ocorrências mais recentes de 120.")).toBeTruthy();
    // A static message, not a live region.
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows no per-occurrence action without the actions context", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(2), total: 2 }} paginasVisiveis={1} />);

    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows no notice before any action succeeded", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: itens(2), total: 2 }} paginasVisiveis={1} />);

    // The notice group is named by its message.
    expect(screen.queryByRole("group", { name: /Ocorrência separada|Categoria corrigida/ })).toBeNull();
  });

  it("shows an empty state when there is nothing to list", () => {
    render(<ListaOcorrencias demandaId={7} pagina={{ itens: [], total: 0 }} paginasVisiveis={1} />);

    expect(screen.getByText("Nenhuma ocorrência para mostrar.")).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
  });
});
