import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FormularioAutorizacao } from "./FormularioAutorizacao";
import {
  MSG_AUTORIZADO,
  MSG_EMAIL_INVALIDO,
  MSG_JA_AUTORIZADO,
  MSG_PAPEL_INVALIDO,
  MSG_REVISE,
  type EstadoAutorizacao,
} from "./estado";

const mocks = vi.hoisted(() => ({ autorizarServidor: vi.fn() }));

vi.mock("./actions", () => ({ autorizarServidor: mocks.autorizarServidor }));

const SUCESSO: EstadoAutorizacao = { tipo: "sucesso", mensagem: MSG_AUTORIZADO };

beforeEach(() => {
  mocks.autorizarServidor.mockReset().mockResolvedValue(SUCESSO);
});

const campoEmail = () => screen.getByLabelText("E-mail da conta Google") as HTMLInputElement;
const campoPapel = () => screen.getByLabelText("Papel") as HTMLSelectElement;
const botao = () => screen.getByRole("button", { name: /Autorizar/ }) as HTMLButtonElement;

function montar(onSucesso = vi.fn()) {
  const user = userEvent.setup();
  render(<FormularioAutorizacao onSucesso={onSucesso} />);
  return { user, onSucesso };
}

describe("FormularioAutorizacao: estado inicial", () => {
  it("e um formulario nomeado, com o papel menos privilegiado escolhido e o botao desligado", () => {
    montar();

    expect(screen.getByRole("form", { name: "Autorizar servidor" })).toBeTruthy();
    expect(campoEmail().value).toBe("");
    expect(campoEmail().required).toBe(true);
    expect(campoPapel().value).toBe("SERVIDOR_PUBLICO");
    expect(Array.from(campoPapel().options).map((o) => o.value)).toEqual([
      "SERVIDOR_PUBLICO",
      "ADMINISTRADOR",
    ]);
    expect(botao().disabled).toBe(true);
  });

  it("a dica explica a regra do e-mail e como reativar", () => {
    montar();
    const dica = campoEmail().getAttribute("aria-describedby");
    expect(dica).not.toBeNull();
    const texto = document.getElementById(dica ?? "")?.textContent ?? "";
    expect(texto).toContain("160");
    expect(texto).toContain("reativar");
  });
});

describe("FormularioAutorizacao: validacao no cliente", () => {
  it.each(["maria", "josé@exemplo.test", "a b@exemplo.test", "a@@b.co", `${"a".repeat(161)}@b.co`])(
    "o botao fica desligado para %j",
    async (email) => {
      const { user } = montar();
      // Paste, not keystrokes: the longest value has 166 characters.
      await user.click(campoEmail());
      await user.paste(email);
      expect(botao().disabled).toBe(true);
    },
  );

  it("liga o botao com um e-mail valido, tambem com espacos nas pontas", async () => {
    const { user } = montar();
    await user.type(campoEmail(), "  maria@exemplo.test ");
    expect(botao().disabled).toBe(false);
  });
});

describe("FormularioAutorizacao: envio", () => {
  it("envia e-mail e papel, avisa o pai e limpa o formulario", async () => {
    const { user, onSucesso } = montar();
    await user.type(campoEmail(), "maria@exemplo.test");
    await user.selectOptions(campoPapel(), "ADMINISTRADOR");

    await user.click(botao());

    await waitFor(() => expect(onSucesso).toHaveBeenCalledWith(MSG_AUTORIZADO));
    const dados = mocks.autorizarServidor.mock.calls[0]?.[1] as FormData;
    expect(dados.get("email")).toBe("maria@exemplo.test");
    expect(dados.get("papel")).toBe("ADMINISTRADOR");
    await waitFor(() => expect(campoEmail().value).toBe(""));
    expect(campoPapel().value).toBe("SERVIDOR_PUBLICO");
  });

  it("bloqueia o segundo envio enquanto o primeiro corre", async () => {
    let terminar: (estado: EstadoAutorizacao) => void = () => undefined;
    mocks.autorizarServidor.mockReturnValue(new Promise((resolve) => (terminar = resolve)));
    const { user } = montar();
    await user.type(campoEmail(), "maria@exemplo.test");

    await user.click(botao());
    await user.click(botao());
    await user.click(botao());

    expect(mocks.autorizarServidor).toHaveBeenCalledTimes(1);
    expect(botao().getAttribute("aria-busy")).toBe("true");
    terminar(SUCESSO);
    await waitFor(() => expect(botao().getAttribute("aria-busy")).toBeNull());
  });

  it("erro de campo: texto no campo, aria-invalid e o foco vai para ele", async () => {
    mocks.autorizarServidor.mockResolvedValue({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { email: MSG_EMAIL_INVALIDO },
    } satisfies EstadoAutorizacao);
    const { user, onSucesso } = montar();
    await user.type(campoEmail(), "maria@exemplo.test");

    await user.click(botao());

    await waitFor(() => expect(document.activeElement).toBe(campoEmail()));
    expect(campoEmail().getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toBe(MSG_EMAIL_INVALIDO);
    // The typed value is kept so it can be corrected.
    expect(campoEmail().value).toBe("maria@exemplo.test");
    expect(onSucesso).not.toHaveBeenCalled();
  });

  it("erro do papel leva o foco ao campo papel", async () => {
    mocks.autorizarServidor.mockResolvedValue({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { papel: MSG_PAPEL_INVALIDO },
    } satisfies EstadoAutorizacao);
    const { user } = montar();
    await user.type(campoEmail(), "maria@exemplo.test");

    await user.click(botao());

    await waitFor(() => expect(document.activeElement).toBe(campoPapel()));
    expect(screen.getByRole("alert").textContent).toBe(MSG_PAPEL_INVALIDO);
  });

  it("conflito (ja autorizado): resumo com role=alert que recebe o foco, sem apagar o e-mail", async () => {
    mocks.autorizarServidor.mockResolvedValue({
      tipo: "erro",
      causa: "conflito",
      mensagem: MSG_JA_AUTORIZADO,
      campos: {},
    } satisfies EstadoAutorizacao);
    const { user } = montar();
    await user.type(campoEmail(), "maria@exemplo.test");

    await user.click(botao());

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toBe(MSG_JA_AUTORIZADO);
    await waitFor(() => expect(document.activeElement).toBe(alerta));
    expect(campoEmail().value).toBe("maria@exemplo.test");
  });

  it("depois de um erro, um novo envio com sucesso limpa o aviso de erro", async () => {
    mocks.autorizarServidor
      .mockResolvedValueOnce({ tipo: "erro", causa: "geral", mensagem: "Falhou.", campos: {} })
      .mockResolvedValueOnce(SUCESSO);
    const { user } = montar();
    await user.type(campoEmail(), "maria@exemplo.test");

    await user.click(botao());
    expect((await screen.findByRole("alert")).textContent).toBe("Falhou.");
    await user.click(botao());

    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
