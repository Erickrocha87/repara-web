import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { estadoDeErro, estadoDeValidacao, type EstadoEntrar } from "./estado";
import { FormularioEntrar } from "./FormularioEntrar";

const mocks = vi.hoisted(() => ({ entrarComGoogle: vi.fn(), entrarComSenha: vi.fn() }));

vi.mock("./actions", () => ({
  entrarComGoogle: mocks.entrarComGoogle,
  entrarComSenha: mocks.entrarComSenha,
}));

const SENHA_SENTINELA = "senha-sentinela-nao-vaza";

beforeEach(() => {
  mocks.entrarComGoogle.mockReset().mockResolvedValue({ tipo: "inicial" });
  mocks.entrarComSenha.mockReset().mockResolvedValue({ tipo: "inicial" });
});

describe("FormularioEntrar", () => {
  it("has the e-mail and password fields, the buttons and the separator of the prototype", () => {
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
    expect(screen.getByRole("button", { name: "Continuar com o Google" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Esqueci minha senha" })).toBeTruthy();
    expect(screen.getByText("ou")).toBeTruthy();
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

  it("shows the reset guidance for 'Esqueci minha senha' without calling any action", async () => {
    const user = userEvent.setup();
    render(<FormularioEntrar modo="api" />);
    expect(screen.queryByText("Fale com o administrador do painel para redefinir sua senha.")).toBeNull();

    const esqueci = screen.getByRole("button", { name: "Esqueci minha senha" });
    expect((esqueci as HTMLButtonElement).type).toBe("button");
    await user.click(esqueci);

    expect(screen.getByText("Fale com o administrador do painel para redefinir sua senha.")).toBeTruthy();
    expect(esqueci.getAttribute("aria-expanded")).toBe("true");
    expect(mocks.entrarComSenha).not.toHaveBeenCalled();
    expect(mocks.entrarComGoogle).not.toHaveBeenCalled();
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

  it("disables both buttons while the password sign-in is pending and blocks a double submit", async () => {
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
    const google = screen.getByRole("button", { name: "Continuar com o Google" });
    expect(google.getAttribute("aria-disabled")).toBe("true");
    await user.click(google);
    await user.click(entrar);
    expect(mocks.entrarComGoogle).not.toHaveBeenCalled();
    expect(mocks.entrarComSenha).toHaveBeenCalledTimes(1);

    concluir({ tipo: "inicial" });
    await waitFor(() => expect(entrar.getAttribute("aria-busy")).toBeNull());
  });

  it("disables the password button while the Google sign-in is pending", async () => {
    const user = userEvent.setup();
    let concluir: (estado: EstadoEntrar) => void = () => {};
    mocks.entrarComGoogle.mockImplementation(
      () => new Promise<EstadoEntrar>((resolve) => (concluir = resolve)),
    );
    render(<FormularioEntrar modo="api" />);

    await user.click(screen.getByRole("button", { name: "Continuar com o Google" }));

    const entrar = screen.getByRole("button", { name: "Entrar" });
    await waitFor(() => expect(entrar.getAttribute("aria-disabled")).toBe("true"));
    await user.click(entrar);
    expect(mocks.entrarComSenha).not.toHaveBeenCalled();
    concluir({ tipo: "inicial" });
  });

  it("shows the decorative Google logo inside the button without changing its name", () => {
    render(<FormularioEntrar modo="api" />);

    const botao = screen.getByRole("button", { name: "Continuar com o Google" });
    const logo = botao.querySelector("svg[data-logo=google]");
    expect(logo).not.toBeNull();
    expect(logo?.getAttribute("aria-hidden")).toBe("true");
    expect(logo?.querySelectorAll("path")).toHaveLength(4);
  });

  it("labels the Google button for the demo, which never contacts Google", () => {
    render(<FormularioEntrar modo="demo" />);

    expect(screen.getByRole("button", { name: "Entrar (demonstração)" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Google/ })).toBeNull();
    expect(screen.getByLabelText("Senha")).toBeTruthy();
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

  it("calls the Google action on click and announces a failure it returns", async () => {
    const user = userEvent.setup();
    mocks.entrarComGoogle.mockResolvedValue(estadoDeErro("indisponivel"));
    render(<FormularioEntrar modo="api" />);

    await user.click(screen.getByRole("button", { name: "Continuar com o Google" }));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe("Não foi possível entrar agora. Tente em instantes."),
    );
    expect(mocks.entrarComGoogle).toHaveBeenCalledTimes(1);
  });

  it("announces an identical failure again on every submission", async () => {
    const user = userEvent.setup();
    mocks.entrarComGoogle.mockImplementation(async () => estadoDeErro("tenteNovamente"));
    render(<FormularioEntrar modo="api" />);
    await user.click(screen.getByRole("button", { name: "Continuar com o Google" }));
    const primeiro = await screen.findByRole("alert");

    await user.click(screen.getByRole("button", { name: "Continuar com o Google" }));

    await waitFor(() => {
      const segundo = screen.getByRole("alert");
      expect(segundo).not.toBe(primeiro);
      expect(segundo.textContent).toBe("Não foi possível concluir a entrada. Tente novamente.");
    });
    expect(primeiro.isConnected).toBe(false);
    expect(mocks.entrarComGoogle).toHaveBeenCalledTimes(2);
  });

  it("is pending while the Google action runs and blocks a double submit", async () => {
    const user = userEvent.setup();
    let concluir: (estado: EstadoEntrar) => void = () => {};
    mocks.entrarComGoogle.mockImplementation(
      () => new Promise<EstadoEntrar>((resolve) => (concluir = resolve)),
    );
    render(<FormularioEntrar modo="api" />);

    await user.click(screen.getByRole("button", { name: "Continuar com o Google" }));

    const botao = await screen.findByRole("button", { name: /Continuar com o Google/ });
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

    await user.click(screen.getByRole("button", { name: "Continuar com o Google" }));

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    concluir({ tipo: "inicial" });
  });
});
