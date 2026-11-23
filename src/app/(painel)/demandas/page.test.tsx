import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import FilaDemandasPlaceholder from "./page";

// The real component is an async Server Component (tested in its own file).
vi.mock("@/features/demandas/FilaDemandas", () => ({
  FilaDemandas: () => <h1>Fila de demandas</h1>,
}));

describe("FilaDemandasPlaceholder", () => {
  it("renders the page heading", () => {
    render(<FilaDemandasPlaceholder />);

    const heading = screen.getByRole("heading", { level: 1 });

    expect(heading.textContent).toBe("Fila de demandas");
  });
});
