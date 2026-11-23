import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import Loading from "@/app/(painel)/loading";

import { CarregandoPainel } from "./CarregandoPainel";

describe("CarregandoPainel", () => {
  it("announces the loading state once with a status role and pt-BR text", () => {
    render(<CarregandoPainel />);

    const regiao = screen.getByRole("status");

    expect(regiao.getAttribute("aria-busy")).toBe("true");
    expect(regiao.textContent).toBe("Carregando o painel…");
    expect(screen.getByRole("main")).not.toBeNull();
  });

  it("is what loading.tsx of the panel group renders", () => {
    render(<Loading />);

    expect(screen.getByRole("status").textContent).toBe("Carregando o painel…");
  });
});
