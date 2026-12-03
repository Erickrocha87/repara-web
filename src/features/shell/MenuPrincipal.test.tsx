import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MenuPrincipal } from "./MenuPrincipal";

const mocks = vi.hoisted(() => ({ usePathname: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname: mocks.usePathname }));

beforeEach(() => {
  mocks.usePathname.mockReset().mockReturnValue("/demandas");
});

describe("MenuPrincipal", () => {
  it("lists the queue link inside a labelled navigation", () => {
    render(<MenuPrincipal contadores={{ demandasNaoEncerradas: 59, revisoes: 4 }} />);

    const nav = screen.getByRole("navigation", { name: "Principal" });
    const link = screen.getByRole("link", { name: /Fila de demandas/ });

    expect(nav.contains(link)).toBe(true);
    expect(link.getAttribute("href")).toBe("/demandas");
    expect(screen.getByRole("link", { name: /Mapa/ }).getAttribute("href")).toBe("/mapa");
  });

  it("lists the review link with its own counter and accessible description", () => {
    render(<MenuPrincipal contadores={{ demandasNaoEncerradas: 59, revisoes: 4 }} />);

    const link = screen.getByRole("link", { name: /Em revisão/ });

    expect(link.getAttribute("href")).toBe("/revisao");
    expect(link.textContent).toContain("4");
    expect(link.textContent).toContain("para revisar");
    expect(link.textContent).not.toContain("59");
  });

  it("shows a zero review counter and no number when the counters are unavailable", () => {
    const { rerender } = render(<MenuPrincipal contadores={{ demandasNaoEncerradas: 3, revisoes: 0 }} />);
    expect(screen.getByRole("link", { name: /Em revisão/ }).textContent).toContain("0");

    rerender(<MenuPrincipal />);
    expect(screen.getByRole("link", { name: "Em revisão" }).textContent).not.toMatch(/\d/);
  });

  it.each(["/revisao", "/revisao/12"])("marks the review entry (and not the queue) on %s", (caminho) => {
    mocks.usePathname.mockReturnValue(caminho);
    render(<MenuPrincipal />);

    expect(screen.getByRole("link", { name: /Em revisão/ }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /Fila de demandas/ }).getAttribute("aria-current")).toBeNull();
  });

  it("shows the counter with an accessible description", () => {
    render(<MenuPrincipal contadores={{ demandasNaoEncerradas: 59, revisoes: 4 }} />);

    const link = screen.getByRole("link", { name: /Fila de demandas/ });

    expect(link.textContent).toContain("59");
    expect(link.textContent).toContain("não encerradas");
    expect(screen.getByRole("navigation").getAttribute("aria-busy")).toBeNull();
  });

  it("shows a skeleton instead of the number while loading", () => {
    render(<MenuPrincipal carregando />);

    const link = screen.getByRole("link", { name: /Fila de demandas/ });

    expect(screen.getByRole("navigation").getAttribute("aria-busy")).toBe("true");
    expect(link.querySelector("[aria-hidden='true'].animate-pulse")).not.toBeNull();
    expect(link.textContent).not.toMatch(/\d/);
  });

  it("shows no number when the counters are unavailable", () => {
    render(<MenuPrincipal />);

    const link = screen.getByRole("link", { name: "Fila de demandas" });

    expect(link.textContent).not.toMatch(/\d/);
    expect(link.querySelector(".animate-pulse")).toBeNull();
  });

  it("shows a zero counter (empty is not missing)", () => {
    render(<MenuPrincipal contadores={{ demandasNaoEncerradas: 0, revisoes: 0 }} />);

    expect(screen.getByRole("link", { name: /Fila de demandas/ }).textContent).toContain("0");
  });

  it.each(["/demandas", "/demandas/42"])("marks the current page on %s", (caminho) => {
    mocks.usePathname.mockReturnValue(caminho);
    render(<MenuPrincipal />);

    expect(screen.getByRole("link", { name: /Fila de demandas/ }).getAttribute("aria-current")).toBe("page");
  });

  it("hides the Servidores entry from a regular servidor (default)", () => {
    render(<MenuPrincipal />);

    expect(screen.queryByRole("link", { name: /Servidores/ })).toBeNull();
  });

  it("shows the Servidores entry, with no counter, only for an administrator", () => {
    render(<MenuPrincipal administrador contadores={{ demandasNaoEncerradas: 59, revisoes: 4 }} />);

    const link = screen.getByRole("link", { name: "Servidores" });
    expect(link.getAttribute("href")).toBe("/admin/servidores");
    expect(link.textContent).not.toMatch(/\d/);
  });

  it("marks Servidores as the current page on its path", () => {
    mocks.usePathname.mockReturnValue("/admin/servidores");
    render(<MenuPrincipal administrador />);

    expect(screen.getByRole("link", { name: "Servidores" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: /Fila de demandas/ }).getAttribute("aria-current")).toBeNull();
  });

  it.each(["/revisao", "/demandas-antigas"])("does not mark the queue on %s", (caminho) => {    mocks.usePathname.mockReturnValue(caminho);
    render(<MenuPrincipal />);

    expect(screen.getByRole("link", { name: /Fila de demandas/ }).getAttribute("aria-current")).toBeNull();
  });
});
