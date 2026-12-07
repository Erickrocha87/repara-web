import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CHAVE_TOKEN_DA_ABA, TelaConvite, validadeDoLink } from "./TelaConvite";
import { MSG_LINK_INVALIDO, type EstadoConsulta } from "./estado";

const mocks = vi.hoisted(() => ({ consultarConvite: vi.fn(), aceitarConvite: vi.fn() }));

vi.mock("./actions", () => ({
  consultarConvite: mocks.consultarConvite,
  aceitarConvite: mocks.aceitarConvite,
}));

const TOKEN = "Ab_-".repeat(10) + "xyz";
const VALIDO: EstadoConsulta = {
  tipo: "valido",
  convite: { tipo: "CONVITE", papel: "SERVIDOR_PUBLICO", emailMascarado: "co***@exemplo.test" },
};

function abrirCom(fragmento: string) {
  window.history.replaceState(null, "", `/convite${fragmento}`);
  const user = userEvent.setup();
  render(<TelaConvite />);
  return user;
}

beforeEach(() => {
  mocks.consultarConvite.mockReset().mockResolvedValue(VALIDO);
  mocks.aceitarConvite.mockReset().mockResolvedValue({ tipo: "inicial" });
});

afterEach(() => {
  window.history.replaceState(null, "", "/");
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("TelaConvite", () => {
  it("le o token do fragmento, apaga-o da barra de endereco e confere o link", async () => {
    abrirCom(`#${TOKEN}`);

    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/convite");
    await screen.findByRole("heading", { name: "Crie sua senha" });
    expect(mocks.consultarConvite).toHaveBeenCalledWith(TOKEN);
    expect(document.body.textContent).toContain("co***@exemplo.test");
    expect(document.body.textContent).toContain("servidor público");
  });

  it("em Strict Mode (efeito rodado duas vezes) o token lido na primeira vez nao se perde", async () => {
    window.history.replaceState(null, "", `/convite#${TOKEN}`);
    render(
      <StrictMode>
        <TelaConvite />
      </StrictMode>,
    );

    await screen.findByRole("heading", { name: "Crie sua senha" });
    expect(mocks.consultarConvite).toHaveBeenCalledWith(TOKEN);
    expect(mocks.consultarConvite).not.toHaveBeenCalledWith(undefined);
    expect(window.location.hash).toBe("");
  });

  it("recarregar a pagina (fragmento ja apagado) continua com o link guardado nesta aba", async () => {
    abrirCom(`#${TOKEN}`);
    await screen.findByRole("heading", { name: "Crie sua senha" });
    expect(window.sessionStorage.getItem(CHAVE_TOKEN_DA_ABA)).toBe(TOKEN);
  });

  it("sem fragmento e sem link guardado: vai para a tela de entrada, sem chamar o servidor", async () => {
    const substituir = vi.fn();
    vi.stubGlobal("location", { ...window.location, hash: "", pathname: "/convite", replace: substituir });
    render(<TelaConvite />);

    await waitFor(() => expect(substituir).toHaveBeenCalledWith("/entrar"));
    expect(mocks.consultarConvite).not.toHaveBeenCalled();
  });

  it("um link recusado nao fica guardado na aba", async () => {
    mocks.consultarConvite.mockResolvedValue({ tipo: "invalido", mensagem: MSG_LINK_INVALIDO });
    abrirCom(`#${TOKEN}`);
    await screen.findByRole("alert");
    expect(window.sessionStorage.getItem(CHAVE_TOKEN_DA_ABA)).toBeNull();
  });

  it("a marca fica na coluna do formulario, como no login", async () => {
    abrirCom(`#${TOKEN}`);
    await screen.findByRole("heading", { name: "Crie sua senha" });
    expect(screen.getAllByText("Repara")).toHaveLength(1);
  });

  it("link recusado: uma mensagem so e nenhum formulario", async () => {
    mocks.consultarConvite.mockResolvedValue({ tipo: "invalido", mensagem: MSG_LINK_INVALIDO });
    abrirCom(`#${TOKEN}`);

    expect((await screen.findByRole("alert")).textContent).toContain(MSG_LINK_INVALIDO);
    expect(screen.queryByLabelText("Nova senha")).toBeNull();
  });

  it("o link de nova senha tem titulo e botao proprios", async () => {
    mocks.consultarConvite.mockResolvedValue({
      tipo: "valido",
      convite: { ...VALIDO.convite, tipo: "REDEFINICAO" },
    } satisfies EstadoConsulta);
    abrirCom(`#${TOKEN}`);

    await screen.findByRole("heading", { name: "Crie sua nova senha" });
    expect(screen.getByRole("button", { name: "Salvar senha e entrar" })).toBeTruthy();
  });

  it("o botao so liga com uma senha de 8 caracteres repetida igual, e envia token e senhas", async () => {
    const user = abrirCom(`#${TOKEN}`);
    await screen.findByLabelText("Nova senha");
    const botao = screen.getByRole("button", { name: "Criar senha e entrar" }) as HTMLButtonElement;

    await user.type(screen.getByLabelText("Nova senha"), "curta");
    expect(botao.disabled).toBe(true);
    const regras = screen.getByRole("list", { name: "Requisitos da senha" });
    expect(regras.textContent).toContain("Pelo menos 8 caracteres (falta)");

    await user.type(screen.getByLabelText("Nova senha"), " mas agora longa");
    await user.type(screen.getByLabelText("Repita a senha"), "outra coisa");
    expect(botao.disabled).toBe(true);
    expect(regras.textContent).toContain("Pelo menos 8 caracteres (cumprido)");
    expect(regras.textContent).toContain("As duas senhas iguais (falta)");

    await user.clear(screen.getByLabelText("Repita a senha"));
    await user.type(screen.getByLabelText("Repita a senha"), "curta mas agora longa");
    expect(botao.disabled).toBe(false);
    expect(regras.textContent).toContain("As duas senhas iguais (cumprido)");
    expect((screen.getByLabelText("Nova senha") as HTMLInputElement).autocomplete).toBe("new-password");

    await user.click(botao);

    await waitFor(() => expect(mocks.aceitarConvite).toHaveBeenCalledTimes(1));
    const dados = mocks.aceitarConvite.mock.calls[0]?.[1] as FormData;
    expect(dados.get("token")).toBe(TOKEN);
    expect(dados.get("senha")).toBe("curta mas agora longa");
    expect(dados.get("confirmacao")).toBe("curta mas agora longa");
  });

  it("um link que o servidor recusa no envio troca o formulario pela mensagem", async () => {
    mocks.aceitarConvite.mockResolvedValue({ tipo: "erro", mensagem: MSG_LINK_INVALIDO, invalido: true });
    const user = abrirCom(`#${TOKEN}`);
    await screen.findByLabelText("Nova senha");
    await user.type(screen.getByLabelText("Nova senha"), "uma frase longa");
    await user.type(screen.getByLabelText("Repita a senha"), "uma frase longa");

    await user.click(screen.getByRole("button", { name: "Criar senha e entrar" }));

    expect((await screen.findByRole("alert")).textContent).toContain(MSG_LINK_INVALIDO);
    expect(screen.queryByLabelText("Nova senha")).toBeNull();
  });

  it("mostra ate quando o link vale, no fuso do painel", async () => {
    mocks.consultarConvite.mockResolvedValue({
      tipo: "valido",
      convite: { ...VALIDO.convite, expiraEm: "2026-12-06T04:14:00Z" },
    } satisfies EstadoConsulta);
    abrirCom(`#${TOKEN}`);

    await screen.findByRole("heading", { name: "Crie sua senha" });
    expect(document.body.textContent).toContain("O link vale até 06/12 às 01:14 e funciona uma vez.");
  });

  it("validadeDoLink: sem data ou data ilegivel nao inventa prazo", () => {
    expect(validadeDoLink(undefined)).toBeUndefined();
    expect(validadeDoLink("ontem")).toBeUndefined();
  });
});
