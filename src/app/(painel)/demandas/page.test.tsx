import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import PaginaFilaDemandas from "./page";

const mocks = vi.hoisted(() => ({ recebido: [] as unknown[] }));

// The real component is an async Server Component (tested in its own file).
vi.mock("@/features/demandas/FilaDemandas", () => ({
  FilaDemandas: (props: { searchParams: unknown }) => {
    mocks.recebido.push(props.searchParams);
    return <h1>Fila de demandas</h1>;
  },
}));
vi.mock("@/features/demandas/CarregandoFila", () => ({
  CarregandoFila: () => <p role="status">carregando</p>,
}));

describe("PaginaFilaDemandas", () => {
  it("renders the queue and hands the searchParams promise over untouched", () => {
    const searchParams = Promise.resolve({ aba: "encerradas" });

    render(<PaginaFilaDemandas searchParams={searchParams} />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Fila de demandas");
    expect(mocks.recebido).toContain(searchParams);
  });
});
