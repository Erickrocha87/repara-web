import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PainelRepositorio } from "@/server/painel/portas";

import { Sidebar } from "./Sidebar";

// The async Server Component is tested on its own (MenuComContadores.test.tsx).
vi.mock("./MenuComContadores", () => ({
  MenuComContadores: ({ administrador }: { administrador?: boolean }) => (
    <nav aria-label="Principal">{administrador === true ? "menu-admin" : "menu"}</nav>
  ),
}));

describe("Sidebar", () => {
  it("shows brand and menu in a labelled landmark; the manager and Sair moved to the top bar", () => {
    render(
      <Sidebar
        gestor={{ nome: "Ana Souza", papel: "SERVIDOR_PUBLICO" }}
        repositorio={{} as PainelRepositorio}
      />,
    );

    const barra = screen.getByRole("complementary", { name: "Barra lateral" });

    expect(barra.textContent).toContain("Repara");
    expect(barra.textContent).toContain("Painel da prefeitura");
    expect(barra.contains(screen.getByRole("navigation", { name: "Principal" }))).toBe(true);
    expect(barra.textContent).not.toContain("Ana Souza");
    expect(screen.queryByRole("button", { name: "Sair" })).toBeNull();
    // A regular servidor does not get the administrator menu.
    expect(barra.textContent).not.toContain("menu-admin");
  });

  it("tells the menu the manager is an administrator only for that role", () => {
    render(
      <Sidebar
        gestor={{ nome: "Ana Souza", papel: "ADMINISTRADOR" }}
        repositorio={{} as PainelRepositorio}
      />,
    );

    expect(screen.getByRole("navigation", { name: "Principal" }).textContent).toBe("menu-admin");
  });
});
