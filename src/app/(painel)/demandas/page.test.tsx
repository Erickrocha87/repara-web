import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import FilaDemandasPlaceholder from "./page";

describe("FilaDemandasPlaceholder", () => {
  it("renders the page heading", () => {
    render(<FilaDemandasPlaceholder />);

    const heading = screen.getByRole("heading", { level: 1 });

    expect(heading.textContent).toBe("Fila de demandas");
  });
});
