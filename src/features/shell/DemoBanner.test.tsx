import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { DemoBanner } from "./DemoBanner";

describe("DemoBanner", () => {
  it("mostra a faixa de demonstracao em modo demo", () => {
    render(<DemoBanner modo="demo" />);
    expect(screen.getByRole("note").textContent).toBe(
      "Ambiente de demonstração: dados fictícios",
    );
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("nao usa as cores da situacao Aberta", () => {
    render(<DemoBanner modo="demo" />);
    expect(screen.getByRole("note").className).not.toContain("situacao-aberta");
  });

  it("nao renderiza nada em modo api", () => {
    const { container } = render(<DemoBanner modo="api" />);
    expect(container.innerHTML).toBe("");
  });
});
