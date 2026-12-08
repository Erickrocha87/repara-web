import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Contadores } from "@/server/painel/dominio";

import { MenuAtualizado } from "./MenuAtualizado";

const mocks = vi.hoisted(() => ({
  pathname: { atual: "/demandas" },
  refresh: vi.fn(),
  lerContadoresDoMenu: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname.atual,
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("./actions", () => ({ lerContadoresDoMenu: mocks.lerContadoresDoMenu }));

const UMA: Contadores = { demandasNaoEncerradas: 5, revisoes: 1 };
const DUAS: Contadores = { demandasNaoEncerradas: 5, revisoes: 2 };

const badge = () => screen.getByRole("link", { name: /Em revisão/ }).textContent;

let visibilidade: DocumentVisibilityState = "visible";
Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibilidade });

function voltarParaAAba(): void {
  visibilidade = "visible";
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(() => {
  mocks.pathname.atual = "/demandas";
  mocks.refresh.mockReset();
  mocks.lerContadoresDoMenu.mockReset().mockResolvedValue(DUAS);
  visibilidade = "visible";
});

describe("MenuAtualizado", () => {
  it("shows the layout's counters and reads nothing on the first render", () => {
    render(<MenuAtualizado contadores={UMA} />);

    expect(badge()).toContain("1");
    expect(mocks.lerContadoresDoMenu).not.toHaveBeenCalled();
  });

  it("reads them again on a navigation, without refreshing the page (regression: stale badge)", async () => {
    const { rerender } = render(<MenuAtualizado contadores={UMA} />);

    mocks.pathname.atual = "/revisao";
    rerender(<MenuAtualizado contadores={UMA} />);

    await waitFor(() => expect(badge()).toContain("2"));
    expect(mocks.lerContadoresDoMenu).toHaveBeenCalledTimes(1);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("back on the tab, a changed number also refreshes the page", async () => {
    render(<MenuAtualizado contadores={UMA} />);

    voltarParaAAba();

    await waitFor(() => expect(badge()).toContain("2"));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it("back on the tab, unchanged numbers do not refresh the page", async () => {
    mocks.lerContadoresDoMenu.mockResolvedValue(UMA);
    render(<MenuAtualizado contadores={UMA} />);

    voltarParaAAba();

    await waitFor(() => expect(mocks.lerContadoresDoMenu).toHaveBeenCalledTimes(1));
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("hiding the tab reads nothing", () => {
    render(<MenuAtualizado contadores={UMA} />);

    visibilidade = "hidden";
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(mocks.lerContadoresDoMenu).not.toHaveBeenCalled();
  });

  it.each([
    ["no numbers", () => mocks.lerContadoresDoMenu.mockResolvedValue(undefined)],
    ["a failed call", () => mocks.lerContadoresDoMenu.mockRejectedValue(new Error("rede"))],
  ])("%s keeps the numbers on screen", async (_caso, preparar) => {
    preparar();
    render(<MenuAtualizado contadores={UMA} />);

    voltarParaAAba();

    await waitFor(() => expect(mocks.lerContadoresDoMenu).toHaveBeenCalledTimes(1));
    expect(badge()).toContain("1");
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("reads one at a time", async () => {
    let concluir: (c: Contadores) => void = () => undefined;
    mocks.lerContadoresDoMenu.mockReturnValue(
      new Promise<Contadores>((resolve) => {
        concluir = resolve;
      }),
    );
    render(<MenuAtualizado contadores={UMA} />);

    voltarParaAAba();
    voltarParaAAba();
    expect(mocks.lerContadoresDoMenu).toHaveBeenCalledTimes(1);

    await act(async () => concluir(DUAS));
    expect(badge()).toContain("2");
  });

  it("new numbers from a layout render replace the ones read here", async () => {
    const { rerender } = render(<MenuAtualizado contadores={UMA} />);
    voltarParaAAba();
    await waitFor(() => expect(badge()).toContain("2"));

    rerender(<MenuAtualizado contadores={{ demandasNaoEncerradas: 5, revisoes: 3 }} />);

    expect(badge()).toContain("3");
  });
});
