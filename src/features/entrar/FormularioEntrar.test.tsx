import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { estadoDeErro, type EstadoEntrar } from "./estado";
import { FormularioEntrar } from "./FormularioEntrar";

const mocks = vi.hoisted(() => ({ entrarComGoogle: vi.fn() }));

vi.mock("./actions", () => ({ entrarComGoogle: mocks.entrarComGoogle }));

beforeEach(() => {
  mocks.entrarComGoogle.mockReset().mockResolvedValue({ tipo: "inicial" });
});

describe("FormularioEntrar", () => {
  it("has a single Google button and no e-mail or password fields", () => {
    render(<FormularioEntrar modo="api" />);

    expect(screen.getByRole("button", { name: "Entrar com Google" })).toBeTruthy();
    expect(screen.queryByLabelText("E-mail")).toBeNull();
    expect(screen.queryByLabelText("Senha")).toBeNull();
    expect(document.querySelector("input[type=password]")).toBeNull();
    expect(screen.queryByText(/senha/i)).toBeNull();
  });

  it("labels the button for the demo, which never contacts Google", () => {
    render(<FormularioEntrar modo="demo" />);

    expect(screen.getByRole("button", { name: "Entrar (demonstração)" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Google/ })).toBeNull();
  });

  it("starts without an alert and with the static notice", () => {
    render(<FormularioEntrar modo="api" />);

    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.querySelector("[aria-live]")).toBeNull();
    expect(
      screen.getByText("Acesso restrito a servidores autorizados. As ações ficam registradas com seu nome."),
    ).toBeTruthy();
  });

  it("shows the message that came back from the Google round trip", () => {
    render(<FormularioEntrar modo="api" estadoInicial={estadoDeErro("naoAutorizado")} />);

    expect(screen.getByRole("alert").textContent).toBe(
      "Sua conta Google não tem acesso ao painel. Peça a um administrador.",
    );
  });

  it("calls the action on click and announces a failure it returns", async () => {
    const user = userEvent.setup();
    mocks.entrarComGoogle.mockResolvedValue(estadoDeErro("indisponivel"));
    render(<FormularioEntrar modo="api" />);

    await user.click(screen.getByRole("button", { name: "Entrar com Google" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("Não foi possível entrar agora. Tente em instantes."),
    );
    expect(mocks.entrarComGoogle).toHaveBeenCalledTimes(1);
  });

  it("announces an identical failure again on every submission", async () => {
    const user = userEvent.setup();
    mocks.entrarComGoogle.mockImplementation(async () => estadoDeErro("tenteNovamente"));
    render(<FormularioEntrar modo="api" />);
    await user.click(screen.getByRole("button", { name: "Entrar com Google" }));
    const primeiro = await screen.findByRole("alert");

    await user.click(screen.getByRole("button", { name: "Entrar com Google" }));

    await waitFor(() => {
      const segundo = screen.getByRole("alert");
      expect(segundo).not.toBe(primeiro);
      expect(segundo.textContent).toBe("Não foi possível concluir a entrada. Tente novamente.");
    });
    expect(primeiro.isConnected).toBe(false);
    expect(mocks.entrarComGoogle).toHaveBeenCalledTimes(2);
  });

  it("is pending while the action runs and blocks a double submit", async () => {
    const user = userEvent.setup();
    let concluir: (estado: EstadoEntrar) => void = () => {};
    mocks.entrarComGoogle.mockImplementation(
      () => new Promise<EstadoEntrar>((resolve) => (concluir = resolve)),
    );
    render(<FormularioEntrar modo="api" />);

    await user.click(screen.getByRole("button", { name: "Entrar com Google" }));

    const botao = await screen.findByRole("button", { name: /Entrar com Google/ });
    await waitFor(() => expect(botao.getAttribute("aria-busy")).toBe("true"));
    await user.click(botao);
    expect(mocks.entrarComGoogle).toHaveBeenCalledTimes(1);

    concluir({ tipo: "inicial" });
    await waitFor(() => expect(botao.getAttribute("aria-busy")).toBeNull());
  });

  it("hides a message while the next attempt is pending", async () => {
    const user = userEvent.setup();
    let concluir: (estado: EstadoEntrar) => void = () => {};
    mocks.entrarComGoogle.mockImplementation(
      () => new Promise<EstadoEntrar>((resolve) => (concluir = resolve)),
    );
    render(<FormularioEntrar modo="api" estadoInicial={estadoDeErro("limite", 300)} />);
    expect(screen.getByRole("alert").textContent).toBe("Muitas tentativas. Tente de novo em 5 min.");

    await user.click(screen.getByRole("button", { name: "Entrar com Google" }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    concluir({ tipo: "inicial" });
  });
});
