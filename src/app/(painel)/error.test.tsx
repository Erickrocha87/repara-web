import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import ErroDoPainel from "./error";

describe("(painel)/error", () => {
  it("shows app-owned text only and lets the user retry", async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    // Next also passes `error` (message and digest); the page must never render them.
    const props = {
      retry,
      error: Object.assign(new Error("SEGREDO-do-servidor"), { digest: "DIGEST-123" }),
    } as unknown as { retry: () => void };
    const { container } = render(<ErroDoPainel {...props} />);

    const alerta = screen.getByRole("alert");
    expect(alerta.textContent).toContain("Algo deu errado nesta página");
    expect(alerta.textContent).toContain("Nada do que você salvou se perdeu.");
    expect(screen.getByRole("link", { name: "Ir para a fila" }).getAttribute("href")).toBe("/demandas");
    expect(container.textContent).not.toContain("SEGREDO-do-servidor");
    expect(container.textContent).not.toContain("DIGEST-123");

    await user.click(screen.getByRole("button", { name: "Tentar de novo" }));

    expect(retry).toHaveBeenCalledTimes(1);
  });
});
