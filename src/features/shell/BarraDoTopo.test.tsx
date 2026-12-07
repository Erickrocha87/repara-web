import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { BarraDoTopo } from "./BarraDoTopo";

const mocks = vi.hoisted(() => ({ caminho: "/demandas/3222" }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.caminho }));
vi.mock("@/features/entrar/actions", () => ({ sair: vi.fn() }));

function renderizar() {
  return render(<BarraDoTopo gestor={{ nome: "Ana Souza", papel: "ADMINISTRADOR" }} orgao="Prefeitura de Capão da Canoa" />);
}

describe("BarraDoTopo", () => {
  beforeEach(() => {
    mocks.caminho = "/demandas/3222";
  });

  it("shows the context and the trail of the page, the section as a link", () => {
    renderizar();

    const trilha = screen.getByRole("navigation", { name: "Trilha" });
    expect(trilha.textContent).toContain("Console Prefeitura");
    expect(within(trilha).getByRole("link", { name: "Fila de demandas" }).getAttribute("href")).toBe("/demandas");
    expect(within(trilha).getByText("Demanda #3222").getAttribute("aria-current")).toBe("page");
  });

  it("marks the section itself as the current page on a section page", () => {
    mocks.caminho = "/mapa";
    renderizar();

    const trilha = screen.getByRole("navigation", { name: "Trilha" });
    expect(within(trilha).queryByRole("link")).toBeNull();
    expect(within(trilha).getByText("Mapa").getAttribute("aria-current")).toBe("page");
  });

  it("has the account menu, closed until the manager button is used", async () => {
    const user = userEvent.setup();
    renderizar();

    const botao = screen.getByRole("button", { name: "Conta: Ana Souza, Administrador" });
    expect(botao.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("menuitem", { name: "Sair" })).toBeNull();

    await user.click(botao);

    expect(botao.getAttribute("aria-expanded")).toBe("true");
    const menu = screen.getByRole("menu", { name: "Conta" });
    expect(menu.textContent).toContain("Administrador · Prefeitura de Capão da Canoa");
    const sair = within(menu).getByRole("menuitem", { name: "Sair" });
    expect(sair.getAttribute("type")).toBe("submit");
    expect(sair.closest("form")).not.toBeNull();
    // "Meu perfil" first (it takes the focus), then "Sair".
    const perfil = within(menu).getByRole("menuitem", { name: "Meu perfil" });
    expect(perfil.getAttribute("href")).toBe("/perfil");
    expect(document.activeElement).toBe(perfil);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(sair);
    await user.keyboard("{ArrowDown}");
    expect(document.activeElement).toBe(perfil);
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(sair);
  });

  it("closes with Escape, returning the focus to the button, and on a click outside", async () => {
    const user = userEvent.setup();
    renderizar();
    const botao = screen.getByRole("button", { name: /Conta/ });

    await user.click(botao);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(botao);

    await user.click(botao);
    expect(screen.getByRole("menu")).toBeTruthy();
    await user.click(screen.getByRole("navigation", { name: "Trilha" }));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens with ArrowDown on the button", async () => {
    const user = userEvent.setup();
    renderizar();

    screen.getByRole("button", { name: /Conta/ }).focus();
    await user.keyboard("{ArrowDown}");

    expect(document.activeElement).toBe(screen.getByRole("menuitem", { name: "Meu perfil" }));
  });
});
