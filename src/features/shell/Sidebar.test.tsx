import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PainelRepositorio } from "@/server/painel/portas";

import { Sidebar } from "./Sidebar";

// The async Server Component is tested on its own (MenuComContadores.test.tsx).
vi.mock("./MenuComContadores", () => ({
  MenuComContadores: () => <nav aria-label="Principal">menu</nav>,
}));
vi.mock("@/features/entrar/actions", () => ({ sair: vi.fn() }));

describe("Sidebar", () => {
  it("shows brand, menu, the manager and the Sair form in a labelled landmark", () => {
    render(
      <Sidebar
        gestor={{ nome: "Ana Souza", papel: "SERVIDOR_PUBLICO" }}
        repositorio={{} as PainelRepositorio}
      />,
    );

    const barra = screen.getByRole("complementary", { name: "Barra lateral" });

    expect(barra.textContent).toContain("Repara");
    expect(barra.textContent).toContain("Painel do servidor");
    expect(barra.contains(screen.getByRole("navigation", { name: "Principal" }))).toBe(true);
    expect(barra.textContent).toContain("Ana Souza");
    expect(barra.textContent).toContain("Servidor público");
    const sair = screen.getByRole("button", { name: "Sair" });
    expect(sair.closest("form")).not.toBeNull();
  });
});
