import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ErroDaDemanda } from "./ErroDaDemanda";

describe("ErroDaDemanda", () => {
  it("shows the title and message with a retry button", () => {
    render(<ErroDaDemanda titulo="Não foi possível carregar a demanda." mensagem="Erro no servidor. Tente novamente." />);

    expect(screen.getByRole("alert").textContent).toContain("Não foi possível carregar a demanda.");
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("with reentrar, offers a plain link that ends the session instead of a retry", () => {
    render(<ErroDaDemanda titulo="T" mensagem="Sua sessão expirou. Entre novamente." reentrar />);

    const link = screen.getByRole("link", { name: "Entrar novamente" });
    expect(link.getAttribute("href")).toBe("/sessao/expirada");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
