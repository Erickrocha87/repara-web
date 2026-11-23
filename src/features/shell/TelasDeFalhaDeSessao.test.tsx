import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TelaAcessoNegado, TelaSessaoIndisponivel } from "./TelasDeFalhaDeSessao";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("TelaAcessoNegado", () => {
  it("mostra a mensagem em pt-BR como alerta, sem botao de repetir", () => {
    render(<TelaAcessoNegado />);
    expect(screen.getByRole("alert").textContent).toBe("Você não tem permissão para esta ação.");
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("TelaSessaoIndisponivel", () => {
  it("mostra a mensagem e Tentar novamente recarrega a pagina", () => {
    const recarregar = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload: recarregar });
    render(<TelaSessaoIndisponivel />);
    expect(screen.getByRole("alert").textContent).toContain(
      "Não foi possível conferir sua sessão agora.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(recarregar).toHaveBeenCalledTimes(1);
  });
});
