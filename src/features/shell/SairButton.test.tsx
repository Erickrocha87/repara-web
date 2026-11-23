import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SairButton } from "./SairButton";

const mocks = vi.hoisted(() => ({ sair: vi.fn() }));

vi.mock("@/features/entrar/actions", () => ({ sair: mocks.sair }));

beforeEach(() => {
  mocks.sair.mockReset().mockResolvedValue(undefined);
});

describe("SairButton", () => {
  it("is a submit button inside a form, not a link", () => {
    render(<SairButton />);

    const botao = screen.getByRole("button", { name: "Sair" });

    expect(botao.getAttribute("type")).toBe("submit");
    expect(botao.closest("form")).not.toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("calls the sair action when submitted", async () => {
    const user = userEvent.setup();
    render(<SairButton />);

    await user.click(screen.getByRole("button", { name: "Sair" }));

    await waitFor(() => expect(mocks.sair).toHaveBeenCalledTimes(1));
  });

  it("is busy while the action runs and blocks a double submit", async () => {
    const user = userEvent.setup();
    let concluir: () => void = () => {};
    mocks.sair.mockImplementation(() => new Promise<void>((resolve) => (concluir = resolve)));
    render(<SairButton />);

    await user.click(screen.getByRole("button", { name: "Sair" }));

    const botao = await screen.findByRole("button", { name: /Sair/ });
    await waitFor(() => expect(botao.getAttribute("aria-busy")).toBe("true"));
    await user.click(botao);
    expect(mocks.sair).toHaveBeenCalledTimes(1);

    concluir();
    await waitFor(() => expect(botao.getAttribute("aria-busy")).toBeNull());
  });
});
