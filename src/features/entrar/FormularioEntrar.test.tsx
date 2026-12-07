import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { estadoDeErro, estadoDeValidacao, type EstadoEntrar } from "./estado";
import { FormularioEntrar } from "./FormularioEntrar";

// `entrarComGoogle` stands for the demo button's action (`entrarNaDemonstracao`).
const mocks = vi.hoisted(() => ({ entrarComGoogle: vi.fn(), entrarComSenha: vi.fn() }));

vi.mock("./actions", () => ({
  entrarNaDemonstracao: mocks.entrarComGoogle,
  entrarComSenha: mocks.entrarComSenha,
}));

const SENHA_SENTINELA = "senha-sentinela-nao-vaza";

beforeEach(() => {
  mocks.entrarComGoogle.mockReset().mockResolvedValue({ tipo: "inicial" });
  mocks.entrarComSenha.mockReset().mockResolvedValue({ tipo: "inicial" });
});

describe("FormularioEntrar", () => {
  it("has only the e-mail and password fields and one button: no Google, no separator", () => {
    render(<FormularioEntrar modo="api" />);

    const email = screen.getByLabelText("E-mail") as HTMLInputElement;
    expect(email.type).toBe("email");
    expect(email.required).toBe(true);
    expect(email.getAttribute("autocomplete")).toBe("username");
    expect(email.placeholder).toBe("ana.souza@portoalegre.rs.gov.br");
    const senha = screen.getByLabelText("Senha") as HTMLInputElement;
    expect(senha.type).toBe("password");
    expect(senha.required).toBe(true);
    expect(senha.getAttribute("autocomplete")).toBe("current-password");
    expect(screen.getByRole("button", { name: "Entrar" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Google/ })).toBeNull();
    expect(screen.queryByText("ou")).toBeNull();
    expect(document.body.textContent).not.toContain("Google");
  });

  it("toggles the password visibility with aria-pressed and a matching label", async () => {
    const user = userEvent.setup();
    render(<FormularioEntrar modo="api" />);
    const senha = screen.getByLabelText("Senha") as HTMLInputElement;

    const mostrar = screen.getByRole("button", { name: "Mostrar senha" });
    expect(mostrar.getAttribute("aria-pressed")).toBe("false");
    await user.click(mostrar);

    expect(senha.type).toBe("text");
    const ocultar = screen.getByRole("button", { name: "Ocultar senha" });
    expect(ocultar.getAttribute("aria-pressed")).toBe("true");
    await user.click(ocultar);
    expect(senha.type).toBe("password");
  });

  it("has no 'Esqueci minha senha' control", () => {
    render(<FormularioEntrar modo="api" />);

    expect(screen.queryByRole("button", { name: /Esqueci minha senha/i })).toBeNull();
    expect(screen.queryByText(/Esqueci minha senha/i)).toBeNull();
  });

  it("submits the typed e-mail and password to the password action only", async () => {
    const user = userEvent.setup();
    render(<FormularioEntrar modo="api" />);

    await user.type(screen.getByLabelText("E-mail"), "ana@exemplo.test");
    await user.type(screen.getByLabelText("Senha"), SENHA_SENTINELA);
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => expect(mocks.entrarComSenha).toHaveBeenCalledTimes(1));
    const dados = mocks.entrarComSenha.mock.calls[0]?.[1] as FormData;
    expect(dados.get("email")).toBe("ana@exemplo.test");
    expect(dados.get("senha")).toBe(SENHA_SENTINELA);
    expect(mocks.entrarComGoogle).not.toHaveBeenCalled();
  });

  it("submits with Enter in the password field", async () => {
    const user = userEvent.setup();
    render(<FormularioEntrar modo="api" />);

    await user.type(screen.getByLabelText("E-mail"), "ana@exemplo.test");
    await user.type(screen.getByLabelText("Senha"), "x{Enter}");

    await waitFor(() => expect(mocks.entrarComSenha).toHaveBeenCalledTimes(1));
  });

  it("after a failure clears the password, keeps the e-mail and announces the message", async () => {
    const user = userEvent.setup();
    mocks.entrarComSenha.mockResolvedValue(estadoDeErro("credenciais"));
    render(<FormularioEntrar modo="api" />);
    await user.type(screen.getByLabelText("E-mail"), "ana@exemplo.test");
    await user.type(screen.getByLabelText("Senha"), SENHA_SENTINELA);

    await user.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("E-mail ou senha incorretos."));
    expect((screen.getByLabelText("Senha") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("E-mail") as HTMLInputElement).value).toBe("ana@exemplo.test");
    expect(document.body.innerHTML).not.toContain(SENHA_SENTINELA);
  });

  it("flags the field that failed local validation", async () => {
    const user = userEvent.setup();
    mocks.entrarComSenha.mockResolvedValue(estadoDeValidacao("senha", "Informe a senha."));
    render(<FormularioEntrar modo="api" />);

    await user.type(screen.getByLabelText("E-mail"), "ana@exemplo.test");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Informe a senha."));
    expect(screen.getByLabelText("Senha").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText("E-mail").getAttribute("aria-invalid")).toBeNull();
  });

  it("is pending while the password sign-in runs and blocks a double submit", async () => {
    const user = userEvent.setup();
    let concluir: (estado: EstadoEntrar) => void = () => {};
    mocks.entrarComSenha.mockImplementation(
      () => new Promise<EstadoEntrar>((resolve) => (concluir = resolve)),
    );
    render(<FormularioEntrar modo="api" />);
    await user.type(screen.getByLabelText("E-mail"), "ana@exemplo.test");
    await user.type(screen.getByLabelText("Senha"), "abc");

    await user.click(screen.getByRole("button", { name: "Entrar" }));

    const entrar = await screen.findByRole("button", { name: /Entrar/ });
    await waitFor(() => expect(entrar.getAttribute("aria-busy")).toBe("true"));
    await user.click(entrar);
    expect(mocks.entrarComSenha).toHaveBeenCalledTimes(1);

    concluir({ tipo: "inicial" });
    await waitFor(() => expect(entrar.getAttribute("aria-busy")).toBeNull());
  });

  it("the demo has a one-click button besides the form, which never needs typing", async () => {
    const user = userEvent.setup();
    mocks.entrarComGoogle.mockResolvedValue(estadoDeErro("indisponivel"));
    render(<FormularioEntrar modo="demo" />);

    await user.click(screen.getByRole("button", { name: "Entrar (demonstração)" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("Não foi possível entrar agora. Tente em instantes."),
    );
    expect(mocks.entrarComGoogle).toHaveBeenCalledTimes(1);
    expect(mocks.entrarComSenha).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Senha")).toBeTruthy();
  });

  it("the api mode has no demo button", () => {
    render(<FormularioEntrar modo="api" />);
    expect(screen.queryByRole("button", { name: "Entrar (demonstração)" })).toBeNull();
  });

  it("starts without an alert and with the static notice", () => {
    render(<FormularioEntrar modo="api" />);

    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.querySelector("[aria-live]")).toBeNull();
    expect(
      screen.getByText("Acesso só por convite de um administrador. As ações ficam registradas com seu nome."),
    ).toBeTruthy();
  });

  it("announces an identical failure again on every submission", async () => {
    const user = userEvent.setup();
    mocks.entrarComSenha.mockImplementation(async () => estadoDeErro("credenciais"));
    render(<FormularioEntrar modo="api" />);
    await user.type(screen.getByLabelText("E-mail"), "ana@exemplo.test");
    await user.type(screen.getByLabelText("Senha"), "abc");
    await user.click(screen.getByRole("button", { name: "Entrar" }));
    const primeiro = await screen.findByRole("alert");

    await user.type(screen.getByLabelText("Senha"), "abc");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => {
      const segundo = screen.getByRole("alert");
      expect(segundo).not.toBe(primeiro);
      expect(segundo.textContent).toBe("E-mail ou senha incorretos.");
    });
    expect(mocks.entrarComSenha).toHaveBeenCalledTimes(2);
  });
});
