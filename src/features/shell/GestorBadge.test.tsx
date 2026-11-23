import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { GestorBadge } from "./GestorBadge";

describe("GestorBadge", () => {
  it("shows the name and the role of the manager", () => {
    render(<GestorBadge gestor={{ nome: "Ana Souza", papel: "SERVIDOR_PUBLICO" }} />);

    expect(screen.getByText("Ana Souza")).toBeTruthy();
    expect(screen.getByText("Servidor público")).toBeTruthy();
  });

  it("does not render the raw role constant", () => {
    render(<GestorBadge gestor={{ nome: "Ana", papel: "SERVIDOR_PUBLICO" }} />);

    expect(document.body.textContent).not.toContain("SERVIDOR_PUBLICO");
  });
});
