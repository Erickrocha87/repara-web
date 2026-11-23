import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok } from "@/server/api/falhas";
import type { PainelRepositorio } from "@/server/painel/portas";

import { MenuComContadores } from "./MenuComContadores";

const mocks = vi.hoisted(() => ({ usePathname: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname: mocks.usePathname }));

beforeEach(() => {
  mocks.usePathname.mockReset().mockReturnValue("/demandas");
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

    expect(screen.getByRole("link", { name: /Fila de demandas/ }).textContent).toContain("59");
  });

  it("still renders the menu, without numbers or server text, when the counters fail", async () => {
    render(
      await MenuComContadores({ repositorio: repositorioCom(falhou({ tipo: "servidor" })) }),
    );

    const link = screen.getByRole("link", { name: "Fila de demandas" });
    expect(link.textContent).not.toMatch(/\d/);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
