import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import NaoEncontrada from "./not-found";
import PaginaDetalheDemanda from "./page";

const mocks = vi.hoisted(() => ({ recebido: [] as { params: unknown; searchParams: unknown }[] }));

// The real component is an async Server Component (tested in its own file).
vi.mock("@/features/demanda/DetalheDemanda", () => ({
  DetalheDemanda: (props: { params: unknown; searchParams: unknown }) => {
    mocks.recebido.push(props);
    return <h1>Detalhe</h1>;
  },
}));
vi.mock("@/features/demanda/CarregandoDemanda", () => ({
  CarregandoDemanda: () => <p role="status">carregando</p>,
}));

describe("PaginaDetalheDemanda", () => {
  it("renders the detail and hands params and searchParams over as promises, untouched", () => {
    const params = Promise.resolve({ id: "42" });
    const searchParams = Promise.resolve({});

    render(<PaginaDetalheDemanda params={params} searchParams={searchParams} />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Detalhe");
    expect(mocks.recebido[0]?.params).toBe(params);
    expect(mocks.recebido[0]?.searchParams).toBe(searchParams);
  });
});

describe("not-found of the demanda segment", () => {
  it("shows the spec copy", () => {
    render(<NaoEncontrada />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Demanda não encontrada");
  });
});
