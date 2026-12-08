import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok } from "@/server/api/falhas";
import type { PainelRepositorio } from "@/server/painel/portas";

import { MenuComContadores } from "./MenuComContadores";

const mocks = vi.hoisted(() => ({ usePathname: vi.fn(), rethrow: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: mocks.usePathname,
  useRouter: () => ({ refresh: vi.fn() }),
  unstable_rethrow: mocks.rethrow,
}));
vi.mock("./actions", () => ({ lerContadoresDoMenu: vi.fn() }));

beforeEach(() => {
  mocks.usePathname.mockReset().mockReturnValue("/demandas");
  mocks.rethrow.mockReset();
});

const repositorioCom = (resultado: unknown) =>
  ({ contadores: vi.fn().mockResolvedValue(resultado) }) as unknown as PainelRepositorio;

describe("MenuComContadores", () => {
  it("passes the loaded counters to the menu", async () => {
    render(
      await MenuComContadores({
        repositorio: repositorioCom(ok({ demandasNaoEncerradas: 59, revisoes: 4 })),
      }),
    );

    expect(screen.getByRole("link", { name: /Em revisão/ }).textContent).toContain("4");
  });

  it("shows the Servidores entry only when told the manager is an administrator", async () => {
    const repositorio = repositorioCom(ok({ demandasNaoEncerradas: 1, revisoes: 0 }));
    const { unmount } = render(await MenuComContadores({ repositorio }));
    expect(screen.queryByRole("link", { name: "Servidores" })).toBeNull();
    unmount();

    render(await MenuComContadores({ repositorio, administrador: true }));
    expect(screen.getByRole("link", { name: "Servidores" })).toBeTruthy();
  });

  it("still renders the menu, without numbers or server text, when the counters fail", async () => {
    render(
      await MenuComContadores({ repositorio: repositorioCom(falhou({ tipo: "servidor" })) }),
    );

    const link = screen.getByRole("link", { name: "Em revisão" });
    expect(link.textContent).not.toMatch(/\d/);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("still renders the menu, without numbers or error text, when the call throws", async () => {
    const repositorio = {
      contadores: vi.fn().mockRejectedValue(new Error("SEGREDO-do-adaptador")),
    } as unknown as PainelRepositorio;

    const { container } = render(await MenuComContadores({ repositorio }));

    const link = screen.getByRole("link", { name: "Em revisão" });
    expect(link.textContent).not.toMatch(/\d/);
    expect(container.textContent).not.toContain("SEGREDO");
  });

  it("rethrows framework control flow thrown by the call", async () => {
    mocks.rethrow.mockImplementation((erro: unknown) => {
      throw erro;
    });
    const sinal = new Error("NEXT_REDIRECT");
    const repositorio = {
      contadores: vi.fn().mockRejectedValue(sinal),
    } as unknown as PainelRepositorio;

    await expect(MenuComContadores({ repositorio })).rejects.toBe(sinal);
    expect(mocks.rethrow).toHaveBeenCalledWith(sinal);
  });
});
