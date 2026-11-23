import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { CarregandoDemanda } from "./CarregandoDemanda";
import { DemandaNaoEncontrada } from "./DemandaNaoEncontrada";

describe("CarregandoDemanda", () => {
  it("announces the loading state once, with a pt-BR label", () => {
    render(<CarregandoDemanda />);

    const regiao = screen.getByRole("status");
    expect(regiao.getAttribute("aria-busy")).toBe("true");
    expect(regiao.textContent).toBe("Carregando a demanda…");
  });
});

describe("DemandaNaoEncontrada", () => {
  it("says 'Demanda não encontrada' and links back to the queue", () => {
    render(<DemandaNaoEncontrada />);

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Demanda não encontrada");
    expect(screen.getByRole("link", { name: "Voltar à fila de demandas" }).getAttribute("href")).toBe("/demandas");
  });
});
