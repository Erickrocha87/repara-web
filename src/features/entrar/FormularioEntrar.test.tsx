import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EstadoEntrar } from "./estado";
import { FormularioEntrar } from "./FormularioEntrar";

const mocks = vi.hoisted(() => ({ entrar: vi.fn() }));

vi.mock("./actions", () => ({ entrar: mocks.entrar }));

const erro = (causa: "validacao" | "credenciais" | "limite" | "indisponivel", mensagem: string): EstadoEntrar => ({
  tipo: "erro",
  causa,
  mensagem,
  email: "ana@prefeitura.test",
});

beforeEach(() => {
  mocks.entrar.mockReset().mockResolvedValue({ tipo: "inicial" });
});

describe("FormularioEntrar", () => {
  it("has labelled, required fields with the right autocomplete", () => {
    render(<FormularioEntrar />);

    const email = screen.getByLabelText("E-mail") as HTMLInputElement;
    const senha = screen.getByLabelText("Senha") as HTMLInputElement;

    expect(email.type).toBe("email");
    expect(email.autocomplete).toBe("username");
    expect(email.required).toBe(true);
    expect(senha.type).toBe("password");
    expect(senha.autocomplete).toBe("current-password");
    expect(senha.required).toBe(true);
  });

  it("starts with an empty live error region and the static notices", () => {
    render(<FormularioEntrar />);

    const regiao = screen.getByRole("alert");

    expect(regiao.textContent).toBe("");
    expect(regiao.getAttribute("aria-live")).toBe("assertive");
    expect(
      screen.getByText("Acesso restrito. As ações ficam registradas com seu nome."),
    ).toBeTruthy();
    expect(screen.getByText("Esqueci minha senha")).toBeTruthy();
    expect(
      screen.getByText("Fale com o administrador do painel para redefinir sua senha."),
    ).toBeTruthy();
  });

  it("toggles the password visibility with aria-pressed", async () => {
    const user = userEvent.setup();
    render(<FormularioEntrar />);
    const senha = screen.getByLabelText("Senha") as HTMLInputElement;

    await user.click(screen.getByRole("button", { name: "Mostrar senha" }));

    expect(senha.type).toBe("text");
    const botao = screen.getByRole("button", { name: "Ocultar senha" });
    expect(botao.getAttribute("aria-pressed")).toBe("true");

    await user.click(botao);
    expect(senha.type).toBe("password");
  });

  it("submits email and password to the action", async () => {
    const user = userEvent.setup();
    render(<FormularioEntrar />);

    await user.type(screen.getByLabelText("E-mail"), "ana@prefeitura.test");
    await user.type(screen.getByLabelText("Senha"), "s3nha");
    await user.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => expect(mocks.entrar).toHaveBeenCalledTimes(1));
    const dados = mocks.entrar.mock.calls[0]?.[1] as FormData;
    expect(dados.get("email")).toBe("ana@prefeitura.test");
    expect(dados.get("senha")).toBe("s3nha");
  });

  it("is pending while the action runs and blocks a double submit", async () => {
    const user = userEvent.setup();
    let concluir: (estado: EstadoEntrar) => void = () => {};
    mocks.entrar.mockImplementation(
      () => new Promise<EstadoEntrar>((resolve) => (concluir = resolve)),
    );
    render(<FormularioEntrar />);
    await user.type(screen.getByLabelText("E-mail"), "ana@prefeitura.test");
    await user.type(screen.getByLabelText("Senha"), "s3nha");

    await user.click(screen.getByRole("button", { name: "Entrar" }));

    const botao = await screen.findByRole("button", { name: /Entrar/ });
    await waitFor(() => expect(botao.getAttribute("aria-busy")).toBe("true"));
    await user.click(botao);
    expect(mocks.entrar).toHaveBeenCalledTimes(1);

    concluir({ tipo: "inicial" });
    await waitFor(() => expect(botao.getAttribute("aria-busy")).toBeNull());
  });

  it.each([
    ["credenciais", "E-mail ou senha incorretos."],
    ["limite", "Muitas tentativas. Tente de novo em 5 min."],
    ["indisponivel", "Não foi possível entrar agora. Tente em instantes."],
  ] as const)("announces the %s error, keeps the e-mail and clears the password", async (causa, mensagem) => {
    const user = userEvent.setup();
    mocks.entrar.mockResolvedValue(erro(causa, mensagem));
    render(<FormularioEntrar />);
    await user.type(screen.getByLabelText("E-mail"), "ana@prefeitura.test");
    await user.type(screen.getByLabelText("Senha"), "errada");

    await user.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(mensagem));
    expect((screen.getByLabelText("E-mail") as HTMLInputElement).value).toBe("ana@prefeitura.test");
    expect((screen.getByLabelText("Senha") as HTMLInputElement).value).toBe("");
    expect(document.body.textContent).not.toContain("errada");
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("Senha")));
  });

  it("focuses the e-mail field on a validation error", async () => {
    const user = userEvent.setup();
    mocks.entrar.mockResolvedValue(erro("validacao", "Informe um e-mail e uma senha válidos."));
    render(<FormularioEntrar />);
    await user.type(screen.getByLabelText("E-mail"), "ana@prefeitura.test");
    await user.type(screen.getByLabelText("Senha"), "x");

    await user.click(screen.getByRole("button", { name: "Entrar" }));

    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText("E-mail")));
    expect(screen.getByRole("alert").textContent).toBe("Informe um e-mail e uma senha válidos.");
  });
});
