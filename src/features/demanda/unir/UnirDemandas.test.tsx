import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CandidataVista, EstadoUniao, ResultadoBusca } from "./estado";
import { UnirDemandas, type UnirDemandasProps } from "./UnirDemandas";

const mocks = vi.hoisted(() => ({
  unirDemandas: vi.fn(),
  buscarCandidatasUniao: vi.fn(),
  irParaEntrar: vi.fn(),
}));

vi.mock("./actions", () => ({
  unirDemandas: mocks.unirDemandas,
  buscarCandidatasUniao: mocks.buscarCandidatasUniao,
}));
vi.mock("./navegar", () => ({ irParaEntrar: mocks.irParaEntrar }));

// The summary group is named by its message (`aria-labelledby`), so the name is the text.
const aviso = (nome: string | RegExp) => screen.getByRole("group", { name: nome });

const PROPS: UnirDemandasProps = { demandaId: 42, relatos: 2, versao: "v1", encerrada: false };

const A: CandidataVista = {
  id: 7,
  endereco: "Rua B, 5",
  distanciaMetros: 120,
  relatos: 3,
  status: "ABERTA",
};
const B: CandidataVista = { id: 9, distanciaMetros: 300, relatos: 1, status: "EM_ANDAMENTO" };

const SUCESSO: EstadoUniao = {
  tipo: "sucesso",
  origemId: 7,
  mensagem: "Demandas unidas: a demanda 7 foi incorporada à demanda 42.",
};

const lista = (...candidatas: CandidataVista[]): ResultadoBusca => ({ tipo: "ok", candidatas });

beforeEach(() => {
  mocks.buscarCandidatasUniao.mockReset().mockResolvedValue(lista(A, B));
  mocks.unirDemandas.mockReset().mockResolvedValue(SUCESSO);
  mocks.irParaEntrar.mockReset();
});

async function abrir(props: Partial<UnirDemandasProps> = {}) {
  const user = userEvent.setup();
  const resultado = render(<UnirDemandas {...PROPS} {...props} />);
  const gatilho = screen.getByRole("button", { name: "Unir" });
  await user.click(gatilho);
  return { user, gatilho, ...resultado };
}

const unir = () => screen.getByRole("button", { name: /Unir demandas/ }) as HTMLButtonElement;

async function escolher(user: ReturnType<typeof userEvent.setup>, nome: RegExp) {
  await user.click(await screen.findByRole("radio", { name: nome }));
}

describe("UnirDemandas: trigger", () => {
  it("opens a labelled dialog and loads the candidates for this demanda", async () => {
    await abrir();

    expect(screen.getByRole("dialog", { name: "Unir demandas" })).toBeTruthy();
    await screen.findAllByRole("radio");
    expect(mocks.buscarCandidatasUniao).toHaveBeenCalledWith(42, "");
  });

  it("is aria-disabled (still focusable) for a closed demanda and cannot open the dialog", async () => {
    const user = userEvent.setup();
    render(<UnirDemandas {...PROPS} encerrada descritoPor="aviso" />);

    const gatilho = screen.getByRole("button", { name: "Unir" }) as HTMLButtonElement;
    expect(gatilho.disabled).toBe(false);
    expect(gatilho.getAttribute("aria-disabled")).toBe("true");
    expect(gatilho.getAttribute("aria-describedby")).toBe("aviso");
    await user.click(gatilho);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.buscarCandidatasUniao).not.toHaveBeenCalled();
  });

  it("the live region exists before any merge, so the text is announced when it appears", () => {
    render(<UnirDemandas {...PROPS} />);

    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("closes with Escape and returns focus to the trigger", async () => {
    const { user, gatilho } = await abrir();
    await screen.findAllByRole("radio");

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(gatilho);
  });

  it("Cancelar closes without calling the merge", async () => {
    const { user } = await abrir();
    await screen.findAllByRole("radio");

    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.unirDemandas).not.toHaveBeenCalled();
  });
});

describe("UnirDemandas: candidates", () => {
  it("shows a loading text while the list is fetched", async () => {
    mocks.buscarCandidatasUniao.mockReturnValue(new Promise(() => undefined));
    await abrir();

    expect(screen.getByText("Carregando demandas…")).toBeTruthy();
    expect(unir().disabled).toBe(true);
  });

  it("each candidate shows address (or 'Demanda N'), distance, reports and status", async () => {
    await abrir();

    const primeira = await screen.findByRole("radio", { name: /Rua B, 5/ });
    expect(primeira.closest("label")?.textContent).toContain("Demanda 7, a 120 m daqui");
    expect(primeira.closest("label")?.textContent).toContain("3 relatos");
    expect(primeira.closest("label")?.textContent).toContain("Aberta");
    const segunda = screen.getByRole("radio", { name: /Demanda 9/ });
    expect(segunda.closest("label")?.textContent).toContain("a 300 m daqui");
    expect(segunda.closest("label")?.textContent).toContain("1 relato ·");
    expect(segunda.closest("label")?.textContent).toContain("Em andamento");
  });

  it("none is preselected and the merge button starts disabled", async () => {
    await abrir();

    const opcoes = (await screen.findAllByRole("radio")) as HTMLInputElement[];
    expect(opcoes.some((o) => o.checked)).toBe(false);
    expect(unir().disabled).toBe(true);
  });

  it("an empty list says there is nothing nearby", async () => {
    mocks.buscarCandidatasUniao.mockResolvedValue(lista());
    await abrir();

    expect(await screen.findByText("Nenhuma demanda da mesma categoria por perto.")).toBeTruthy();
    expect(unir().disabled).toBe(true);
  });

  it("an error shows app text with a retry that loads again", async () => {
    mocks.buscarCandidatasUniao.mockResolvedValueOnce({ tipo: "erro", mensagem: "Erro no servidor. Tente novamente." });
    const { user } = await abrir();

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("Não foi possível carregar as demandas.");
    expect(alerta.textContent).toContain("Erro no servidor. Tente novamente.");

    await user.click(within(alerta).getByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findAllByRole("radio")).toHaveLength(2);
    expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(2);
  });

  it("a thrown error of the call becomes the error state", async () => {
    mocks.buscarCandidatasUniao.mockRejectedValueOnce(new Error("rede"));
    await abrir();

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("Não foi possível buscar as demandas. Tente novamente.");
    expect(alerta.textContent).not.toContain("rede");
    expect(mocks.irParaEntrar).not.toHaveBeenCalled();
  });

  it("a refused session navigates to the login screen and is NOT shown as a failed search", async () => {
    mocks.buscarCandidatasUniao.mockResolvedValueOnce({ tipo: "sessaoExpirada" });
    await abrir();

    await waitFor(() => expect(mocks.irParaEntrar).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.body.textContent).not.toContain("Não foi possível buscar as demandas");
  });

  it("a refused session on a later search also navigates", async () => {
    const { user } = await abrir();
    await screen.findAllByRole("radio");
    mocks.buscarCandidatasUniao.mockResolvedValueOnce({ tipo: "sessaoExpirada" });

    await user.type(screen.getByLabelText("Buscar por endereço ou número"), "9{Enter}");

    await waitFor(() => expect(mocks.irParaEntrar).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("searching sends the trimmed text to the server and shows the answer", async () => {
    const { user } = await abrir();
    await screen.findAllByRole("radio");
    mocks.buscarCandidatasUniao.mockResolvedValue(lista(B));

    await user.type(screen.getByLabelText("Buscar por endereço ou número"), "  9  ");
    await user.click(screen.getByRole("button", { name: "Buscar" }));

    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(1));
    expect(mocks.buscarCandidatasUniao).toHaveBeenLastCalledWith(42, "9");
  });

  it("a search with no result says so, differently from the empty list", async () => {
    const { user } = await abrir();
    await screen.findAllByRole("radio");
    mocks.buscarCandidatasUniao.mockResolvedValue(lista());

    await user.type(screen.getByLabelText("Buscar por endereço ou número"), "zzz{Enter}");

    expect(
      await screen.findByText("Nenhuma demanda da mesma categoria encontrada para esta busca."),
    ).toBeTruthy();
  });

  it("does not promise an address search when the repository has no address", async () => {
    await abrir({ buscaPorEndereco: false });

    expect(await screen.findByLabelText("Buscar por protocolo ou número")).toBeTruthy();
    expect(screen.queryByLabelText("Buscar por endereço ou número")).toBeNull();
  });

  it("limits the search field to 100 characters", async () => {
    await abrir();

    const campo = (await screen.findByLabelText("Buscar por endereço ou número")) as HTMLInputElement;
    expect(campo.maxLength).toBe(100);
  });

  it("drops a choice that a new search no longer lists, so it is not sent", async () => {
    const { user } = await abrir();
    await escolher(user, /Rua B, 5/);
    expect(unir().disabled).toBe(false);
    mocks.buscarCandidatasUniao.mockResolvedValue(lista(B));

    await user.type(screen.getByLabelText("Buscar por endereço ou número"), "9{Enter}");

    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(1));
    expect((screen.getByRole("radio") as HTMLInputElement).checked).toBe(false);
    expect(unir().disabled).toBe(true);
  });

  it("an older answer arriving late does not overwrite the newest search", async () => {
    let atrasada: (resposta: ResultadoBusca) => void = () => undefined;
    mocks.buscarCandidatasUniao
      .mockResolvedValueOnce(lista(A, B))
      .mockReturnValueOnce(
        new Promise<ResultadoBusca>((resolve) => {
          atrasada = resolve;
        }),
      )
      .mockResolvedValueOnce(lista(B));
    const { user } = await abrir();
    await screen.findAllByRole("radio");
    const campo = screen.getByLabelText("Buscar por endereço ou número");

    await user.type(campo, "a{Enter}");
    await user.clear(campo);
    await user.type(campo, "9{Enter}");
    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(1));
    atrasada(lista(A));

    await waitFor(() => expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(3));
    expect(screen.getAllByRole("radio")).toHaveLength(1);
    expect(screen.getByRole("radio", { name: /Demanda 9/ })).toBeTruthy();
  });
});

describe("UnirDemandas: preview and confirmation text", () => {
  it("choosing a candidate shows the result with the summed reports and that it cannot be undone", async () => {
    const { user } = await abrir({ relatos: 2 });

    await escolher(user, /Rua B, 5/);

    expect(screen.getByText("Resultado: demanda 42 com 5 relatos")).toBeTruthy();
    const dialogo = screen.getByRole("dialog");
    expect(dialogo.textContent).toContain("A demanda 7 sai da fila e do mapa");
    expect(dialogo.textContent).toContain("O painel não tem como desfazer esta união.");
    expect(unir().disabled).toBe(false);
  });

  it("no preview before a choice", async () => {
    await abrir();
    await screen.findAllByRole("radio");

    expect(screen.queryByText(/Resultado:/)).toBeNull();
  });
});

describe("UnirDemandas: submit", () => {
  it("sends the current id, the version and the chosen id, and nothing else", async () => {
    const { user } = await abrir();
    await escolher(user, /Rua B, 5/);

    await user.click(unir());

    await waitFor(() => expect(mocks.unirDemandas).toHaveBeenCalledTimes(1));
    const dados = mocks.unirDemandas.mock.calls[0][1] as FormData;
    expect(Object.fromEntries(dados.entries())).toEqual({
      demandaId: "42",
      versao: "v1",
      busca: "",
      origemId: "7",
    });
  });

  it("sends the search text of the list the choice came from, so the server can check it was offered", async () => {
    const { user } = await abrir();
    await screen.findAllByRole("radio");
    mocks.buscarCandidatasUniao.mockResolvedValue(lista(B));
    await user.type(screen.getByLabelText("Buscar por endereço ou número"), "9{Enter}");
    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(1));
    await user.click(screen.getByRole("radio"));

    await user.click(unir());

    await waitFor(() => expect(mocks.unirDemandas).toHaveBeenCalledTimes(1));
    const dados = mocks.unirDemandas.mock.calls[0][1] as FormData;
    expect(dados.get("busca")).toBe("9");
    expect(dados.get("origemId")).toBe("9");
  });

  it("success closes the dialog, announces it in a live region and refocuses the trigger", async () => {
    const { user, gatilho } = await abrir();
    await escolher(user, /Rua B, 5/);

    await user.click(unir());

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("status").textContent).toBe(SUCESSO.tipo === "sucesso" ? SUCESSO.mensagem : "");
    expect(document.activeElement).toBe(gatilho);
  });

  it("a conflict stays in the dialog, focused in the summary, and reloads the candidates", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "conflito",
      mensagem: "Esta demanda mudou enquanto você editava.",
      campos: {},
    });
    const { user } = await abrir();
    await escolher(user, /Rua B, 5/);

    await user.click(unir());

    // Named by both paragraphs: the message and the complement.
    const resumo = await screen.findByRole("group", {
      name: "Esta demanda mudou enquanto você editava. Os dados foram atualizados. Revise e tente de novo.",
    });
    expect(resumo.getAttribute("aria-label")).toBeNull();
    expect(resumo.textContent).toContain("Esta demanda mudou enquanto você editava.");
    expect(resumo.textContent).toContain("Os dados foram atualizados.");
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(screen.getByRole("dialog")).toBeTruthy();
    await waitFor(() => expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/Demandas unidas/)).toBeNull();
  });

  it("an error summary is announced once: it takes focus and is not also a live alert", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "geral",
      mensagem: "Erro no servidor. Tente novamente.",
      campos: {},
    });
    const { user } = await abrir();
    await escolher(user, /Rua B, 5/);

    await user.click(unir());

    const resumo = await screen.findByRole("group", { name: "Erro no servidor. Tente novamente." });
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(resumo.closest("[aria-live]")).toBeNull();
  });

  it("a stale choice keeps focus on the summary (not lost with the reloaded list) and marks the choice", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "campo",
      mensagem: "Revise o campo indicado.",
      campos: { origemId: "Escolha uma das demandas da lista." },
    });
    const { user } = await abrir();
    await escolher(user, /Rua B, 5/);

    await user.click(unir());

    const erro = await screen.findByText("Escolha uma das demandas da lista.");
    const primeira = (await screen.findAllByRole("radio"))[0];
    await waitFor(() => expect(primeira.getAttribute("aria-invalid")).toBe("true"));
    expect(primeira.getAttribute("aria-describedby")).toBe(erro.id);
    await waitFor(() => expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(2));
    const resumo = aviso("Revise o campo indicado.");
    expect(resumo.textContent).toContain("Revise o campo indicado.");
    // Real focus: after the reload (which unmounts and remounts the radios) it is still on the summary.
    expect(document.activeElement).toBe(resumo);
    expect(document.activeElement?.isConnected).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("choosing another candidate clears the field error and its summary", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "campo",
      mensagem: "Revise o campo indicado.",
      campos: { origemId: "Escolha uma das demandas da lista." },
    });
    const { user } = await abrir();
    await escolher(user, /Rua B, 5/);
    await user.click(unir());
    await screen.findByText("Escolha uma das demandas da lista.");
    await waitFor(() => expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(2));
    await screen.findAllByRole("radio");

    await user.click(screen.getByRole("radio", { name: /Demanda 9/ }));

    expect(screen.queryByText("Escolha uma das demandas da lista.")).toBeNull();
    expect(screen.queryByRole("group", { name: "Revise o campo indicado." })).toBeNull();
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio.getAttribute("aria-invalid")).toBeNull();
    }
  });

  it("a demanda that becomes closed while the dialog is open keeps it open and says 'Demanda encerrada.'", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<UnirDemandas {...PROPS} />);
    await user.click(screen.getByRole("button", { name: "Unir" }));
    await escolher(user, /Rua B, 5/);

    rerender(<UnirDemandas {...PROPS} encerrada descritoPor="aviso" />);

    expect(screen.getByRole("dialog", { name: "Unir demandas" })).toBeTruthy();
    const resumo = await screen.findByRole("group", { name: "Demanda encerrada." });
    expect(resumo.textContent).toBe("Demanda encerrada.");
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    const enviar = unir();
    expect(enviar.disabled).toBe(false);
    expect(enviar.getAttribute("aria-disabled")).toBe("true");
    await user.click(enviar);
    expect(mocks.unirDemandas).not.toHaveBeenCalled();
    // The user can still close it.
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a closed demanda answer is shown as the text the action returned, without reloading", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "geral",
      mensagem: "Demanda encerrada.",
      campos: {},
    });
    const { user } = await abrir();
    await escolher(user, /Rua B, 5/);

    await user.click(unir());

    expect((await screen.findByRole("group", { name: "Demanda encerrada." })).textContent).toBe(
      "Demanda encerrada.",
    );
    expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(1);
  });

  it("starts clean every time it opens (no old error, no old choice)", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "geral",
      mensagem: "Erro no servidor. Tente novamente.",
      campos: {},
    });
    const { user } = await abrir();
    await escolher(user, /Rua B, 5/);
    await user.click(unir());
    await screen.findByText("Erro no servidor. Tente novamente.");

    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Unir" }));

    await screen.findAllByRole("radio");
    expect(screen.queryByRole("group", { name: "Erro no servidor. Tente novamente." })).toBeNull();
    expect((screen.getAllByRole("radio") as HTMLInputElement[]).some((o) => o.checked)).toBe(false);
  });
});

describe("UnirDemandas: double submit", () => {
  it("while sending, the button is busy, a second click sends nothing and Escape does not close", async () => {
    let concluir: (estado: EstadoUniao) => void = () => undefined;
    mocks.unirDemandas.mockReturnValue(
      new Promise<EstadoUniao>((resolve) => {
        concluir = resolve;
      }),
    );
    const { user } = await abrir();
    await escolher(user, /Rua B, 5/);

    await user.click(unir());
    await waitFor(() => expect(unir().getAttribute("aria-busy")).toBe("true"));
    await user.click(unir());
    await user.click(unir());
    await user.keyboard("{Escape}");

    expect(mocks.unirDemandas).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeTruthy();

    concluir(SUCESSO);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.unirDemandas).toHaveBeenCalledTimes(1);
  });
});
