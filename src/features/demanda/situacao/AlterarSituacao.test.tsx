import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EstadoSituacao } from "./estado";
import { AlterarSituacao, type AlterarSituacaoProps } from "./AlterarSituacao";

const mocks = vi.hoisted(() => ({ alterarSituacao: vi.fn() }));

vi.mock("./actions", () => ({ alterarSituacao: mocks.alterarSituacao }));

const PROPS: AlterarSituacaoProps = {
  demandaId: 42,
  status: "ABERTA",
  versao: "v1",
  transicoes: ["EM_ANDAMENTO", "RESOLVIDA", "REJEITADA"],
  encerrada: false,
};

const SUCESSO: EstadoSituacao = {
  tipo: "sucesso",
  status: "RESOLVIDA",
  mensagem: "Situação alterada para Resolvida.",
};

beforeEach(() => {
  mocks.alterarSituacao.mockReset().mockResolvedValue(SUCESSO);
});

async function abrir(props: Partial<AlterarSituacaoProps> = {}) {
  const user = userEvent.setup();
  const resultado = render(<AlterarSituacao {...PROPS} {...props} />);
  const gatilho = screen.getByRole("button", { name: "Alterar situação" });
  await user.click(gatilho);
  return { user, gatilho, ...resultado };
}

const salvar = () => screen.getByRole("button", { name: /Salvar situação/ }) as HTMLButtonElement;

describe("AlterarSituacao: trigger", () => {
  it("is enabled for an open demanda and opens a labelled dialog with the current status", async () => {
    await abrir();

    const dialogo = screen.getByRole("dialog", { name: "Alterar situação" });
    expect(within(dialogo).getByText("Situação atual:").textContent).toContain("Aberta");
    expect(
      within(dialogo).getByText("Quem acompanha esta demanda passa a ver a nova situação."),
    ).toBeTruthy();
  });

  it("is disabled for a closed demanda and cannot open the dialog", async () => {
    const user = userEvent.setup();
    render(<AlterarSituacao {...PROPS} encerrada transicoes={[]} descritoPor="aviso" />);

    const gatilho = screen.getByRole("button", { name: "Alterar situação" }) as HTMLButtonElement;
    expect(gatilho.getAttribute("aria-disabled")).toBe("true");
    expect(gatilho.getAttribute("aria-describedby")).toBe("aviso");
    await user.click(gatilho);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is disabled with a reason when an open demanda has no allowed transition", async () => {
    const user = userEvent.setup();
    render(<AlterarSituacao {...PROPS} transicoes={[]} />);

    const gatilho = screen.getByRole("button", { name: "Alterar situação" }) as HTMLButtonElement;
    expect(gatilho.getAttribute("aria-disabled")).toBe("true");
    const motivo = screen.getByText("Nenhuma alteração de situação disponível.");
    expect(gatilho.getAttribute("aria-describedby")).toBe(motivo.id);
    await user.click(gatilho);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays focusable (not `disabled`) so focus survives the demanda becoming closed", async () => {
    mocks.alterarSituacao.mockResolvedValue({
      tipo: "sucesso",
      status: "RESOLVIDA",
      mensagem: "Situação alterada para Resolvida.",
    });
    const { user, gatilho, rerender } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));
    await user.click(salvar());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(gatilho);

    // The page data is refreshed by the action: the demanda is now closed.
    rerender(<AlterarSituacao {...PROPS} status="RESOLVIDA" versao="v2" transicoes={[]} encerrada />);

    const depois = screen.getByRole("button", { name: "Alterar situação" }) as HTMLButtonElement;
    expect(depois).toBe(gatilho);
    expect(depois.disabled).toBe(false);
    expect(depois.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(depois);
    expect(screen.getByRole("status").textContent).toBe("Situação alterada para Resolvida.");
  });
});

describe("AlterarSituacao: form", () => {
  it("offers only the allowed transitions, none selected, with the save button disabled", async () => {
    await abrir({ transicoes: ["EM_ANDAMENTO", "REJEITADA"] });

    const opcoes = screen.getAllByRole("radio") as HTMLInputElement[];
    expect(opcoes.map((o) => o.value)).toEqual(["EM_ANDAMENTO", "REJEITADA"]);
    expect(opcoes.some((o) => o.checked)).toBe(false);
    expect(screen.getByRole("group", { name: "Nova situação" })).toBeTruthy();
    expect(salvar().disabled).toBe(true);
    expect(screen.queryByLabelText("Protocolo oficial")).toBeNull();
  });

  it("'Em andamento' asks for the official protocol, prefilled with the existing one", async () => {
    const { user } = await abrir({ numeroProtocolo: "2026/77" });

    await user.click(screen.getByRole("radio", { name: /Em andamento/ }));

    const campo = screen.getByLabelText("Protocolo oficial") as HTMLInputElement;
    expect(campo.value).toBe("2026/77");
    expect(campo.required).toBe(true);
    expect(campo.maxLength).toBe(50);
    expect(salvar().disabled).toBe(false);
  });

  it("keeps save disabled while the required protocol is empty or only spaces", async () => {
    const { user } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Em andamento/ }));
    const campo = screen.getByLabelText("Protocolo oficial");

    expect(salvar().disabled).toBe(true);
    await user.type(campo, "   ");
    expect(salvar().disabled).toBe(true);
    await user.type(campo, "A1");
    expect(salvar().disabled).toBe(false);
  });

  it("other statuses need no protocol and enable save at once", async () => {
    const { user } = await abrir();

    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));

    expect(screen.queryByLabelText("Protocolo oficial")).toBeNull();
    expect(salvar().disabled).toBe(false);
  });

  it("sends the id, the version, the status and the protocol", async () => {
    const { user } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Em andamento/ }));
    await user.type(screen.getByLabelText("Protocolo oficial"), "2026/1");

    await user.click(salvar());

    await waitFor(() => expect(mocks.alterarSituacao).toHaveBeenCalledTimes(1));
    const dados = mocks.alterarSituacao.mock.calls[0][1] as FormData;
    expect(Object.fromEntries(dados.entries())).toEqual({
      demandaId: "42",
      versao: "v1",
      status: "EM_ANDAMENTO",
      numeroProtocolo: "2026/1",
    });
  });

  it("closes with Escape and returns focus to the trigger", async () => {
    const { user, gatilho } = await abrir();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(gatilho);
  });

  it("Cancelar closes without calling the action", async () => {
    const { user } = await abrir();

    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });

  it("drops a choice that the refreshed list no longer allows, so it is not sent", async () => {
    const { user, rerender } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));
    expect(salvar().disabled).toBe(false);

    rerender(<AlterarSituacao {...PROPS} versao="v2" transicoes={["EM_ANDAMENTO"]} />);

    expect((screen.getAllByRole("radio") as HTMLInputElement[]).some((o) => o.checked)).toBe(false);
    expect(salvar().disabled).toBe(true);
  });

  it("after a conflict, a refreshed protocol replaces the typed one and the conflict message stays", async () => {
    mocks.alterarSituacao.mockResolvedValue({
      tipo: "erro",
      causa: "conflito",
      mensagem: "Esta demanda mudou enquanto você editava.",
      campos: {},
    });
    const { user, rerender } = await abrir({ numeroProtocolo: "2026/1" });
    await user.click(screen.getByRole("radio", { name: /Em andamento/ }));
    const campo = screen.getByLabelText("Protocolo oficial") as HTMLInputElement;
    await user.clear(campo);
    await user.type(campo, "DIGITADO");
    await user.click(salvar());
    await screen.findByRole("alert");

    rerender(<AlterarSituacao {...PROPS} numeroProtocolo="2026/99" versao="v2" />);

    expect((screen.getByLabelText("Protocolo oficial") as HTMLInputElement).value).toBe("2026/99");
    expect(screen.getByRole("alert").textContent).toContain("Esta demanda mudou enquanto você editava.");
    expect((screen.getByRole("radio", { name: /Em andamento/ }) as HTMLInputElement).checked).toBe(true);
    const enviado = (screen.getByRole("dialog").querySelector('input[name="versao"]') as HTMLInputElement).value;
    expect(enviado).toBe("v2");
  });

  it("starts clean every time it opens (no old error, no old choice)", async () => {
    mocks.alterarSituacao.mockResolvedValue({
      tipo: "erro",
      causa: "geral",
      mensagem: "Erro no servidor. Tente novamente.",
      campos: {},
    });
    const { user } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));
    await user.click(salvar());
    await screen.findByText("Erro no servidor. Tente novamente.");

    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Alterar situação" }));

    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getAllByRole("radio") as HTMLInputElement[]).some((o) => o.checked)).toBe(false);
  });
});

describe("AlterarSituacao: result", () => {
  it("success closes the dialog, announces the change in a live region and refocuses the trigger", async () => {
    const { user, gatilho } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));

    await user.click(salvar());

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("status").textContent).toBe("Situação alterada para Resolvida.");
    expect(document.activeElement).toBe(gatilho);
  });

  it("the live region exists before the change, so the text is announced when it appears", () => {
    render(<AlterarSituacao {...PROPS} />);

    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("a conflict stays in the dialog with the app message, focused in an alert", async () => {
    mocks.alterarSituacao.mockResolvedValue({
      tipo: "erro",
      causa: "conflito",
      mensagem: "Esta demanda mudou enquanto você editava.",
      campos: {},
    });
    const { user } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));

    await user.click(salvar());

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("Esta demanda mudou enquanto você editava.");
    expect(document.activeElement).toBe(alerta);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.queryByRole("status")?.textContent).toBe("");
  });

  it("a protocol error shows on the field, wired for assistive tech, and takes focus", async () => {
    mocks.alterarSituacao.mockResolvedValue({
      tipo: "erro",
      causa: "campo",
      mensagem: "Revise os campos indicados.",
      campos: { numeroProtocolo: "Informe o protocolo oficial (1 a 50 caracteres)." },
    });
    const { user } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Em andamento/ }));
    await user.type(screen.getByLabelText("Protocolo oficial"), "X");

    await user.click(salvar());

    const campo = (await screen.findByLabelText("Protocolo oficial")) as HTMLInputElement;
    await waitFor(() => expect(campo.getAttribute("aria-invalid")).toBe("true"));
    const descricao = (campo.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    expect(descricao).toContain("Informe o protocolo oficial (1 a 50 caracteres).");
    expect(document.activeElement).toBe(campo);
    expect(screen.getByText("Revise os campos indicados.")).toBeTruthy();
  });

  it("a status error shows on the group and takes focus", async () => {
    mocks.alterarSituacao.mockResolvedValue({
      tipo: "erro",
      causa: "campo",
      mensagem: "Revise os campos indicados.",
      campos: { status: "Escolha uma das situações disponíveis." },
    });
    const { user } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));

    await user.click(salvar());

    const erro = await screen.findByText("Escolha uma das situações disponíveis.");
    const primeira = screen.getAllByRole("radio")[0];
    expect(primeira.getAttribute("aria-invalid")).toBe("true");
    expect(primeira.getAttribute("aria-describedby")).toBe(erro.id);
    await waitFor(() => expect(document.activeElement).toBe(primeira));
  });

  it("every other failure is shown as the text the action returned", async () => {
    mocks.alterarSituacao.mockResolvedValue({
      tipo: "erro",
      causa: "geral",
      mensagem: "Sem conexão com o servidor. Tente novamente.",
      campos: {},
    });
    const { user } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));

    await user.click(salvar());

    expect((await screen.findByRole("alert")).textContent).toBe("Sem conexão com o servidor. Tente novamente.");
  });
});

describe("AlterarSituacao: double submit", () => {
  it("while sending, save is busy, a second click or Enter sends nothing, and Escape does not close", async () => {
    let concluir: (estado: EstadoSituacao) => void = () => undefined;
    mocks.alterarSituacao.mockReturnValue(
      new Promise<EstadoSituacao>((resolve) => {
        concluir = resolve;
      }),
    );
    const { user } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));

    await user.click(salvar());
    await waitFor(() => expect(salvar().getAttribute("aria-busy")).toBe("true"));
    await user.click(salvar());
    await user.click(salvar());
    await user.keyboard("{Escape}");

    expect(mocks.alterarSituacao).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeTruthy();

    concluir(SUCESSO);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.alterarSituacao).toHaveBeenCalledTimes(1);
  });
});
