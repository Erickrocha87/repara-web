import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import EntrarPage from "./page";

const mocks = vi.hoisted(() => ({ recebido: vi.fn() }));

// The real component is an async Server Component (tested in its own file).
vi.mock("@/features/entrar/TelaEntrar", () => ({
  TelaEntrar: (props: { searchParams: Promise<unknown> }) => {
    mocks.recebido(props.searchParams);
    return <h1>Entrar no painel</h1>;
  },
}));

describe("EntrarPage", () => {
  it("passes the searchParams promise on and renders the screen", () => {
    const parametros = Promise.resolve({ expirou: "1" });

    render(<EntrarPage searchParams={parametros} />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Entrar no painel");
    expect(mocks.recebido).toHaveBeenCalledWith(parametros);
  });
});
