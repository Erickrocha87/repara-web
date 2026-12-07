import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EstadoSituacao } from "./estado";
import { AlterarSituacao, type AlterarSituacaoProps } from "./AlterarSituacao";

const mocks = vi.hoisted(() => ({ alterarSituacao: vi.fn(), avisarSucesso: vi.fn() }));

vi.mock("./actions", () => ({ alterarSituacao: mocks.alterarSituacao }));
vi.mock("@/ui/Notificacoes", () => ({ avisarSucesso: mocks.avisarSucesso }));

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
  mocks.avisarSucesso.mockReset();
});

async function abrir(props: Partial<AlterarSituacaoProps> = {}) {
  const user = userEvent.setup();
  const todas = { ...PROPS, ...props };
  const resultado = render(<AlterarSituacao {...todas} />);
  // C8: a closed demanda that can be reopened names the trigger "Reabrir demanda".
  const reabre = (todas.status === "RESOLVIDA" || todas.status === "REJEITADA") && todas.transicoes.length > 0;
  const gatilho = screen.getByRole("button", { name: reabre ? "Reabrir demanda" : "Alterar situação" });
  await user.click(gatilho);
  return { user, gatilho, ...resultado };
}

// C8: inside the dialog, the submit reads "Reabrir demanda" on a closed demanda (the trigger has the same name).
const salvar = () =>
  within(screen.getByRole("dialog")).getByRole("button", {
    name: /Salvar situação|Reabrir demanda/,
  }) as HTMLButtonElement;

describe("AlterarSituacao: trigger", () => {
  it("is enabled for an open demanda and opens a labelled dialog with the current status", async () => {
    await abrir();

    const dialogo = screen.getByRole("dialog", { name: "Alterar situação" });
    expect(within(dialogo).getByText(/Hoje está/).textContent).toContain("Aberta");
    expect(
      within(dialogo).getByText("Quem acompanha esta demanda passa a ver a nova situação."),
    ).toBeTruthy();
  });

  it("is disabled for a closed demanda and cannot open the dialog", async () => {
    const user = userEvent.setup();
    render(<AlterarSituacao {...PROPS} encerrada transicoes={[]} descritoPor="aviso" />);

    const gatilho = screen.getByRole("button", { name: "Alterar situação" }) as HTMLButtonElement;
    expect(gatilho.getAttribute("aria-disabled")).toBe("true");
    const semOpcoes = screen.getByText("Nenhuma alteração de situação disponível.");
    expect(gatilho.getAttribute("aria-describedby")).toBe(`aviso ${semOpcoes.id}`);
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
    expect(mocks.avisarSucesso).toHaveBeenCalledWith("Situação alterada para Resolvida.", { id: "acao-demanda" });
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

  it("shows an existing protocol as read-only text, with no field to send", async () => {
    const { user } = await abrir({ numeroProtocolo: "2026/77" });

    await user.click(screen.getByRole("radio", { name: /Em andamento/ }));

    const dialogo = screen.getByRole("dialog");
    expect(within(dialogo).getByText("2026/77").parentElement?.textContent).toBe(
      "Protocolo oficial: 2026/77",
    );
    expect(screen.queryByLabelText("Protocolo oficial")).toBeNull();
    expect(dialogo.querySelector('[name="numeroProtocolo"]')).toBeNull();
    expect(salvar().disabled).toBe(false);
  });

  it("'Em andamento' requires the protocol when there is none, saying it cannot be changed", async () => {
    const { user } = await abrir();

    await user.click(screen.getByRole("radio", { name: /Em andamento/ }));

    const campo = screen.getByLabelText("Protocolo oficial") as HTMLInputElement;
    expect(campo.value).toBe("");
    expect(campo.required).toBe(true);
    // No `maxLength`: it would cut a pasted value (the rule counts code points).
    expect(campo.getAttribute("maxlength")).toBeNull();
    const dica = document.getElementById(campo.getAttribute("aria-describedby") ?? "");
    expect(dica?.textContent).toContain("Obrigatório para Em andamento.");
    expect(dica?.textContent).toContain("Não pode ser alterado depois de salvo.");
    expect(salvar().disabled).toBe(true);
  });

  it("explains an unacceptable protocol on the field and keeps save disabled", async () => {
    const { user } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));
    const campo = screen.getByLabelText("Protocolo oficial");

    await user.type(campo, "x".repeat(51));

    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toContain("Protocolo inválido.");
    expect(salvar().disabled).toBe(true);
    await user.type(campo, "{Backspace}");
    expect(campo.getAttribute("aria-invalid")).toBeNull();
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

  it("other statuses offer an optional protocol and enable save at once", async () => {
    const { user } = await abrir();

    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));

    const campo = screen.getByLabelText("Protocolo oficial") as HTMLInputElement;
    expect(campo.required).toBe(false);
    const dica = document.getElementById(campo.getAttribute("aria-describedby") ?? "");
    expect(dica?.textContent).toContain("Opcional.");
    expect(dica?.textContent).toContain("Não pode ser alterado depois de salvo.");
    expect(screen.queryByLabelText("Motivo da reabertura")).toBeNull();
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

  it("after a conflict, a refreshed protocol replaces the typed field and the conflict message stays", async () => {
    mocks.alterarSituacao.mockResolvedValue({
      tipo: "erro",
      causa: "conflito",
      mensagem: "Esta demanda mudou enquanto você editava.",
      campos: {},
    });
    const { user, rerender } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Em andamento/ }));
    await user.type(screen.getByLabelText("Protocolo oficial"), "DIGITADO");
    await user.click(salvar());
    await screen.findByRole("alert");

    rerender(<AlterarSituacao {...PROPS} numeroProtocolo="2026/99" versao="v2" />);

    expect(screen.queryByLabelText("Protocolo oficial")).toBeNull();
    expect(screen.getByText("2026/99")).toBeTruthy();
    expect(screen.getByRole("dialog").textContent).not.toContain("DIGITADO");
    expect(screen.getByRole("alert").textContent).toContain("Esta demanda mudou enquanto você editava.");
    expect((screen.getByRole("radio", { name: /Em andamento/ }) as HTMLInputElement).checked).toBe(true);
    const enviado = (screen.getByRole("dialog").querySelector('input[name="versao"]') as HTMLInputElement).value;
    expect(enviado).toBe("v2");
  });

  it("new versao, still no protocol keeps the typed value", async () => {
    mocks.alterarSituacao.mockResolvedValue({
      tipo: "erro",
      causa: "conflito",
      mensagem: "Esta demanda mudou enquanto você editava.",
      campos: {},
    });
    const { user, rerender } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));
    await user.type(screen.getByLabelText("Protocolo oficial"), "DIGITADO");
    await user.click(salvar());
    await screen.findByRole("alert");

    rerender(<AlterarSituacao {...PROPS} versao="v2" />);

    expect((screen.getByLabelText("Protocolo oficial") as HTMLInputElement).value).toBe("DIGITADO");
    await user.click(salvar());
    await waitFor(() => expect(mocks.alterarSituacao).toHaveBeenCalledTimes(2));
    const dados = mocks.alterarSituacao.mock.calls[1][1] as FormData;
    expect(dados.get("versao")).toBe("v2");
    expect(dados.get("numeroProtocolo")).toBe("DIGITADO");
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
  it("success closes the dialog, says it in a toast and refocuses the trigger", async () => {
    const { user, gatilho } = await abrir();
    await user.click(screen.getByRole("radio", { name: /Resolvida/ }));

    await user.click(salvar());

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.avisarSucesso).toHaveBeenCalledWith("Situação alterada para Resolvida.", { id: "acao-demanda" });
    expect(document.activeElement).toBe(gatilho);
    // Owner decision (2026-12-04): no line under the button, it broke the header.
    expect(screen.queryByText(/Situação alterada/)).toBeNull();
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
    expect(mocks.avisarSucesso).not.toHaveBeenCalled();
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

describe("AlterarSituacao: reopening", () => {
  const ENCERRADA: Partial<AlterarSituacaoProps> = {
    status: "RESOLVIDA",
    numeroProtocolo: "2026/9",
    transicoes: ["ABERTA", "EM_ANDAMENTO"],
    encerrada: true,
    descritoPor: "aviso",
  };

  it("a closed demanda with transitions enables the button and offers the reopening targets", async () => {
    const { gatilho } = await abrir(ENCERRADA);

    expect(gatilho.getAttribute("aria-disabled")).toBeNull();
    expect(gatilho.getAttribute("aria-describedby")).toBeNull();
    expect(screen.queryByText("Nenhuma alteração de situação disponível.")).toBeNull();
    expect((screen.getAllByRole("radio") as HTMLInputElement[]).map((o) => o.value)).toEqual([
      "ABERTA",
      "EM_ANDAMENTO",
    ]);
    expect(screen.queryByLabelText("Motivo da reabertura")).toBeNull();
    // C8: the dialog and its submit say "Reabrir demanda", not "Alterar situação".
    expect(screen.getByRole("dialog", { name: "Reabrir demanda" })).toBeTruthy();
    expect(salvar().textContent).toBe("Reabrir demanda");
    expect(screen.queryByRole("button", { name: /Salvar situação/ })).toBeNull();
  });

  it("an open demanda keeps 'Alterar situação' and 'Salvar situação' (C8 only wording for reopening)", async () => {
    await abrir();

    expect(screen.getByRole("dialog", { name: "Alterar situação" })).toBeTruthy();
    expect(salvar().textContent).toBe("Salvar situação");
  });

  it("a closed demanda without transitions is disabled and says there is none", () => {
    render(<AlterarSituacao {...PROPS} encerrada transicoes={[]} />);

    const gatilho = screen.getByRole("button", { name: "Alterar situação" });
    expect(gatilho.getAttribute("aria-disabled")).toBe("true");
    const texto = screen.getByText("Nenhuma alteração de situação disponível.");
    expect(gatilho.getAttribute("aria-describedby")).toBe(texto.id);
  });

  it("a closed demanda without transitions is also described by the no-options sentence", () => {
    render(<AlterarSituacao {...PROPS} {...ENCERRADA} transicoes={[]} />);

    const gatilho = screen.getByRole("button", { name: "Alterar situação" });
    const texto = screen.getByText("Nenhuma alteração de situação disponível.");
    expect(gatilho.getAttribute("aria-describedby")?.split(" ")).toEqual(["aviso", texto.id]);
  });

  it("an open status is not a reopening, even when the demanda is flagged closed", async () => {
    const { user } = await abrir({ encerrada: true, transicoes: ["EM_ANDAMENTO"], numeroProtocolo: "2026/9" });

    await user.click(screen.getByRole("radio", { name: /Em andamento/ }));

    expect(screen.queryByLabelText("Motivo da reabertura")).toBeNull();
    expect(salvar().disabled).toBe(false);
  });

  it("requires a single-line reason before saving and sends it", async () => {
    const { user } = await abrir(ENCERRADA);
    await user.click(screen.getByRole("radio", { name: /Aberta/ }));

    const campo = screen.getByLabelText("Motivo da reabertura") as HTMLInputElement;
    expect(campo.tagName).toBe("INPUT");
    expect(campo.type).toBe("text");
    expect(campo.required).toBe(true);
    expect(salvar().disabled).toBe(true);
    await user.type(campo, "   ");
    expect(salvar().disabled).toBe(true);
    await user.type(campo, "Voltou");
    expect(salvar().disabled).toBe(false);

    await user.click(salvar());

    await waitFor(() => expect(mocks.alterarSituacao).toHaveBeenCalledTimes(1));
    const dados = mocks.alterarSituacao.mock.calls[0][1] as FormData;
    expect(Object.fromEntries(dados.entries())).toEqual({
      demandaId: "42",
      versao: "v1",
      status: "ABERTA",
      motivo: "   Voltou",
    });
  });

  it("explains an unacceptable reason on the field and keeps save disabled", async () => {
    const { user } = await abrir(ENCERRADA);
    await user.click(screen.getByRole("radio", { name: /Aberta/ }));
    const campo = screen.getByLabelText("Motivo da reabertura");

    await user.click(campo);
    await user.paste("a\u200Bb");

    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toContain("Motivo inválido.");
    expect(salvar().disabled).toBe(true);
  });

  it("reopening to 'Em andamento' without a protocol asks for both", async () => {
    const { user } = await abrir({ ...ENCERRADA, numeroProtocolo: undefined });
    await user.click(screen.getByRole("radio", { name: /Em andamento/ }));

    await user.type(screen.getByLabelText("Motivo da reabertura"), "Voltou");
    expect(salvar().disabled).toBe(true);
    await user.type(screen.getByLabelText("Protocolo oficial"), "2026/5");
    expect(salvar().disabled).toBe(false);
  });

  it("a reason error from the action shows on the field and takes focus", async () => {
    mocks.alterarSituacao.mockResolvedValue({
      tipo: "erro",
      causa: "campo",
      mensagem: "Revise os campos indicados.",
      campos: { motivo: "Informe o motivo da reabertura (1 a 500 caracteres)." },
    });
    const { user } = await abrir(ENCERRADA);
    await user.click(screen.getByRole("radio", { name: /Aberta/ }));
    await user.type(screen.getByLabelText("Motivo da reabertura"), "Voltou");

    await user.click(salvar());

    const campo = screen.getByLabelText("Motivo da reabertura") as HTMLInputElement;
    await waitFor(() => expect(campo.getAttribute("aria-invalid")).toBe("true"));
    const descricao = (campo.getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    expect(descricao).toContain("Informe o motivo da reabertura (1 a 500 caracteres).");
    await waitFor(() => expect(document.activeElement).toBe(campo));
    expect(campo.value).toBe("Voltou");
  });

  it("keeps the typed reason when refreshed data arrives", async () => {
    const { user, rerender } = await abrir(ENCERRADA);
    await user.click(screen.getByRole("radio", { name: /Aberta/ }));
    await user.type(screen.getByLabelText("Motivo da reabertura"), "Voltou");

    rerender(<AlterarSituacao {...PROPS} {...ENCERRADA} versao="v2" />);

    expect((screen.getByLabelText("Motivo da reabertura") as HTMLInputElement).value).toBe("Voltou");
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
