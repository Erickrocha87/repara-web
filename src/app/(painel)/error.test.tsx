import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import ErroDoPainel from "./error";

describe("(painel)/error", () => {
  it("shows app-owned text only and lets the user retry", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    render(<ErroDoPainel retry={retry} />);

    const alerta = screen.getByRole("alert");
    expect(alerta.textContent).toContain("Algo deu errado.");
    expect(alerta.textContent).toContain("Não foi possível exibir esta página.");

    await user.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(retry).toHaveBeenCalledTimes(1);
  });
});
