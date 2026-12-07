import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CandidataVista, EstadoUniao, ResultadoBusca } from "./estado";
import { UnirDemandas, type UnirDemandasProps } from "./UnirDemandas";

const mocks = vi.hoisted(() => ({
  unirDemandas: vi.fn(),
  buscarCandidatasUniao: vi.fn(),
  irParaEntrar: vi.fn(),
  avisarSucesso: vi.fn(),
}));

vi.mock("./actions", () => ({
  unirDemandas: mocks.unirDemandas,
  buscarCandidatasUniao: mocks.buscarCandidatasUniao,
}));
vi.mock("./navegar", () => ({ irParaEntrar: mocks.irParaEntrar }));
vi.mock("@/ui/Notificacoes", () => ({ avisarSucesso: mocks.avisarSucesso }));

// The summary group is named by its message (`aria-labelledby`), so the name is the text.
const aviso = (nome: string | RegExp) => screen.getByRole("group", { name: nome });
// For a summary that comes with the action's answer, after something that may commit first.
const avisoAsync = (nome: string | RegExp) => screen.findByRole("group", { name: nome });

// "Em andamento" and no protocol: the guard allows both candidates below (A and B).
const PROPS: UnirDemandasProps = {
  demandaId: 42,
  relatos: 2,
  status: "EM_ANDAMENTO",
  versao: "v1",
  encerrada: false,
};

const A: CandidataVista = {
  id: 7,
  endereco: "Rua B, 5",
  versao: "o7",
  distanciaMetros: 120,
  relatos: 3,
  status: "ABERTA",
};
const B: CandidataVista = {
  id: 9,
  versao: "o9",
  distanciaMetros: 300,
  relatos: 1,
  status: "EM_ANDAMENTO",
};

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
  mocks.avisarSucesso.mockReset();
});

async function abrir(props: Partial<UnirDemandasProps> = {}) {
  const user = userEvent.setup();
  const resultado = render(<UnirDemandas {...PROPS} {...props} />);
  const gatilho = screen.getByRole("button", { name: "Unir com outra demanda" });
  await user.click(gatilho);
  return { user, gatilho, ...resultado };
}

const unir = () => screen.getByRole("button", { name: /Unir demandas/ }) as HTMLButtonElement;

async function escolher(user: ReturnType<typeof userEvent.setup>, nome: RegExp) {
  await user.click(await screen.findByRole("radio", { name: nome }));
}

const NOME_CAIXA = "Entendo que esta união não pode ser desfeita.";
const caixa = () => screen.getByRole("checkbox", { name: NOME_CAIXA }) as HTMLInputElement;

/** The two steps that enable the merge. */
async function escolherEConfirmar(user: ReturnType<typeof userEvent.setup>, nome: RegExp) {
  await escolher(user, nome);
  await user.click(caixa());
}

describe("UnirDemandas: trigger", () => {
  it("opens a labelled dialog and loads the candidates for this demanda", async () => {
    await abrir();

    expect(screen.getByRole("dialog", { name: "Unir com outra demanda" })).toBeTruthy();
    await screen.findAllByRole("radio");
    expect(mocks.buscarCandidatasUniao).toHaveBeenCalledWith(42, "");
  });

  it("is aria-disabled (still focusable) for a closed demanda and cannot open the dialog", async () => {
    const user = userEvent.setup();
    render(<UnirDemandas {...PROPS} encerrada descritoPor="aviso" />);

    const gatilho = screen.getByRole("button", { name: "Unir com outra demanda" }) as HTMLButtonElement;
    expect(gatilho.disabled).toBe(false);
    expect(gatilho.getAttribute("aria-disabled")).toBe("true");
    expect(gatilho.getAttribute("aria-describedby")).toBe("aviso");
    await user.click(gatilho);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.buscarCandidatasUniao).not.toHaveBeenCalled();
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

  it("a candidate without an address is titled by its protocol, else by its number", async () => {
    mocks.buscarCandidatasUniao.mockResolvedValue(
      lista(
        { ...A, numeroProtocolo: "DEMO-0007" },
        { ...B, numeroProtocolo: "DEMO-0009" },
        { ...B, id: 11 },
      ),
    );
    await abrir();

    // The accessible name starts with the title.
    expect(await screen.findByRole("radio", { name: /^Rua B, 5/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /^Protocolo DEMO-0009/ })).toBeTruthy();
    expect(screen.getByRole("radio", { name: /^Demanda 11/ })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: /Protocolo DEMO-0007/ })).toBeNull();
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
    await escolherEConfirmar(user, /Rua B, 5/);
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
  it("choosing a candidate shows the result with the summed reports, the effects and the box", async () => {
    const { user } = await abrir({ relatos: 2 });

    await escolher(user, /Rua B, 5/);

    expect(screen.getByText("Resultado: demanda 42 com 5 relatos")).toBeTruthy();
    const dialogo = screen.getByRole("dialog");
    expect(dialogo.textContent).toContain(
      "A demanda 7 sai da fila e do mapa, e as ocorrências dela passam para a demanda 42.",
    );
    expect(dialogo.textContent).toContain(
      "Quem acompanha a demanda 7 passa a ver a situação e o protocolo da demanda 42.",
    );
    expect(dialogo.textContent).toContain("O histórico da demanda 7 não é copiado.");
    expect(caixa().checked).toBe(false);
    expect(caixa().required).toBe(true);
    expect(caixa().value).toBe("sim");
    expect(unir().disabled).toBe(true);
    await user.click(caixa());
    expect(unir().disabled).toBe(false);
    await user.click(caixa());
    expect(unir().disabled).toBe(true);
  });

  it("changing the choice clears the box", async () => {
    const { user } = await abrir();
    await escolherEConfirmar(user, /Rua B, 5/);

    await user.click(screen.getByRole("radio", { name: /Demanda 9/ }));

    expect(caixa().checked).toBe(false);
    expect(unir().disabled).toBe(true);
    await user.click(screen.getByRole("radio", { name: /Rua B, 5/ }));
    expect(caixa().checked).toBe(false);
  });

  it("a new search clears the box, even when it lists the choice again", async () => {
    const { user } = await abrir();
    await escolherEConfirmar(user, /Rua B, 5/);

    await user.type(screen.getByLabelText("Buscar por endereço ou número"), "Rua{Enter}");

    await waitFor(() => expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(2));
    await screen.findAllByRole("radio");
    expect(caixa().checked).toBe(false);
    expect(unir().disabled).toBe(true);
  });

  it("no preview before a choice", async () => {
    await abrir();
    await screen.findAllByRole("radio");

    expect(screen.queryByText(/Resultado:/)).toBeNull();
  });
});

describe("UnirDemandas: panel guard", () => {
  const COM_PROTOCOLO: CandidataVista = { ...A, numeroProtocolo: "DEMO-0007" };
  const AVANCADA =
    "A demanda 9 está em andamento e esta está aberta. Para quem a acompanha não ver a situação voltar, faça a união a partir da demanda 9.";

  it("marks only the candidates that cannot be absorbed", async () => {
    await abrir({ status: "ABERTA" });

    const bloqueada = await screen.findByRole("radio", { name: /Demanda 9/ });
    expect(bloqueada.closest("label")?.textContent).toMatch(
      /Em andamento · não pode ser absorvida$/,
    );
    const livre = screen.getByRole("radio", { name: /Rua B, 5/ });
    expect(livre.closest("label")?.textContent).not.toContain("não pode ser absorvida");
  });

  it("a more advanced candidate shows why and the reverse link, with no preview or box", async () => {
    const { user } = await abrir({ status: "ABERTA" });

    await escolher(user, /Demanda 9/);

    const grupo = screen.getByRole("group", { name: AVANCADA });
    expect(grupo.getAttribute("tabindex")).toBe("0");
    expect(grupo.closest("[aria-live]")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    const link = within(grupo).getByRole("link", { name: "Abrir demanda 9" });
    expect(link.getAttribute("href")).toBe("/demandas/9");
    expect(screen.queryByText(/Resultado:/)).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    // Choosing does not take focus away from the radios.
    expect(document.activeElement).toBe(screen.getByRole("radio", { name: /Demanda 9/ }));

    const enviar = unir();
    expect(enviar.disabled).toBe(false);
    expect(enviar.getAttribute("aria-disabled")).toBe("true");
    const descricao = enviar.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(descricao)?.textContent).toBe(AVANCADA);
    await user.click(enviar);
    screen.getByRole("radio", { name: /Demanda 9/ }).focus();
    await user.keyboard("{Enter}");
    expect(mocks.unirDemandas).not.toHaveBeenCalled();
  });

  it("a candidate with a protocol gives the protocol reason, without printing the protocol", async () => {
    mocks.buscarCandidatasUniao.mockResolvedValue(lista(COM_PROTOCOLO));
    const { user } = await abrir({ status: "ABERTA" });

    await escolher(user, /Rua B, 5/);

    const grupo = screen.getByRole("group", {
      name: "A demanda 7 tem protocolo. Para quem a acompanha não perder o protocolo, faça a união a partir da demanda 7.",
    });
    expect(within(grupo).getByRole("link", { name: "Abrir demanda 7" })).toBeTruthy();
    expect(grupo.textContent).not.toContain("DEMO-0007");
  });

  it("when neither direction works there is no link", async () => {
    mocks.buscarCandidatasUniao.mockResolvedValue(lista(COM_PROTOCOLO));
    const { user } = await abrir({ numeroProtocolo: "DEMO-0042" });

    await escolher(user, /Rua B, 5/);

    expect(
      screen.getByRole("group", {
        name: "Não é possível unir estas demandas pelo painel: nos dois sentidos, quem acompanha uma delas perderia o protocolo ou veria a situação voltar.",
      }),
    ).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(unir().getAttribute("aria-disabled")).toBe("true");
  });

  it("choosing an allowed candidate removes the message and the button's description", async () => {
    const { user } = await abrir({ status: "ABERTA" });
    await escolher(user, /Demanda 9/);

    await escolher(user, /Rua B, 5/);

    expect(screen.queryByRole("group", { name: AVANCADA })).toBeNull();
    expect(unir().getAttribute("aria-describedby")).toBeNull();
    expect(unir().getAttribute("aria-disabled")).toBeNull();
    expect(screen.getByText(/Resultado:/)).toBeTruthy();
  });

  it("only the checked blocked radio is described by the reason, without moving focus", async () => {
    const { user } = await abrir({ status: "ABERTA" });

    await escolher(user, /Demanda 9/);

    const bloqueada = screen.getByRole("radio", { name: /Demanda 9/ });
    const descricao = bloqueada.getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(descricao)?.textContent).toBe(AVANCADA);
    expect(screen.getByRole("radio", { name: /Rua B, 5/ }).getAttribute("aria-describedby")).toBeNull();
    expect(document.activeElement).toBe(bloqueada);
    expect(screen.getByText(AVANCADA).closest('[aria-live], [role="alert"], [role="status"]')).toBeNull();

    await escolher(user, /Rua B, 5/);

    expect(bloqueada.getAttribute("aria-describedby")).toBeNull();
  });

  it("a blocked first radio keeps the choice error and adds the reason to its description", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "campo",
      mensagem: "Revise o campo indicado.",
      campos: { origemId: "Escolha uma das demandas da lista.", confirmacao: "Confirme." },
    });
    // B (blocked for an open demanda) comes first.
    mocks.buscarCandidatasUniao.mockResolvedValue(lista(B, A));
    const { user } = await abrir({ status: "ABERTA" });
    await escolherEConfirmar(user, /Rua B, 5/);
    await user.click(unir());
    await screen.findByText("Escolha uma das demandas da lista.");

    await escolher(user, /Demanda 9/);

    const ids = (
      screen.getByRole("radio", { name: /Demanda 9/ }).getAttribute("aria-describedby") ?? ""
    ).split(" ");
    expect(ids.map((id) => document.getElementById(id)?.textContent)).toEqual([
      "Escolha uma das demandas da lista.",
      AVANCADA,
    ]);
    // The box error has no box to belong to.
    expect(screen.queryByText("Confirme.")).toBeNull();
  });

  it.each<[string, MouseEventInit]>([
    ["Ctrl", { ctrlKey: true }],
    ["Meta", { metaKey: true }],
    ["Shift", { shiftKey: true }],
    ["Alt", { altKey: true }],
    ["a non-primary button", { button: 1 }],
  ])("a click on the reverse link with %s keeps the dialog open", async (_nome, opcoes) => {
    const { user } = await abrir({ status: "ABERTA" });
    await escolher(user, /Demanda 9/);
    const link = screen.getByRole("link", { name: "Abrir demanda 9" });
    link.addEventListener("click", (evento) => evento.preventDefault());

    fireEvent.click(link, opcoes);

    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("following the reverse link closes the dialog", async () => {
    const { user } = await abrir({ status: "ABERTA" });
    await escolher(user, /Demanda 9/);
    const link = screen.getByRole("link", { name: "Abrir demanda 9" });
    // jsdom cannot navigate: only the dialog's own reaction is under test.
    link.addEventListener("click", (evento) => evento.preventDefault());

    await user.click(link);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.unirDemandas).not.toHaveBeenCalled();
  });
});

describe("UnirDemandas: submit", () => {
  it("a box error from the server is shown, then on the box, until it is checked", async () => {
    const mensagem = "Confirme que a união não pode ser desfeita.";
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "campo",
      mensagem: "Revise o campo indicado.",
      campos: { confirmacao: mensagem },
    });
    const { user } = await abrir();
    await escolherEConfirmar(user, /Rua B, 5/);

    await user.click(unir());

    expect(await screen.findByText(mensagem)).toBeTruthy();
    expect(screen.queryByRole("checkbox")).toBeNull();
    // No box yet: the summary holds the text, and is named by it too.
    const resumo = aviso(`Revise o campo indicado. ${mensagem}`);
    expect(within(resumo).getByText(mensagem)).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(resumo));

    await escolher(user, /Rua B, 5/);

    // The box shows it now: once, and no longer in the summary.
    expect(screen.getAllByText(mensagem)).toHaveLength(1);
    expect(within(aviso("Revise o campo indicado.")).queryByText(mensagem)).toBeNull();
    expect(caixa().getAttribute("aria-invalid")).toBe("true");
    const descricao = caixa().getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(descricao)?.textContent).toBe(mensagem);

    await user.click(caixa());

    expect(screen.queryByText(mensagem)).toBeNull();
    expect(caixa().getAttribute("aria-invalid")).toBeNull();
    expect(screen.queryByRole("group", { name: /Revise o campo indicado/ })).toBeNull();
    expect(unir().disabled).toBe(false);
  });

  it("a box error is hidden, with its summary, while the chosen candidate is blocked", async () => {
    const mensagem = "Confirme que a união não pode ser desfeita.";
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "campo",
      mensagem: "Revise o campo indicado.",
      campos: { confirmacao: mensagem },
    });
    const { user } = await abrir({ status: "ABERTA" });
    await escolherEConfirmar(user, /Rua B, 5/);
    await user.click(unir());
    await screen.findByText(mensagem);

    await escolher(user, /Demanda 9/);

    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(screen.queryByText(mensagem)).toBeNull();
    expect(screen.queryByRole("group", { name: /Revise o campo indicado/ })).toBeNull();

    // An allowed choice brings the box back, still with its error.
    await escolher(user, /Rua B, 5/);
    const descricao = caixa().getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(descricao)?.textContent).toBe(mensagem);
  });

  it.each<[string, ResultadoBusca, string]>([
    ["an empty list", lista(), "Nenhuma demanda da mesma categoria por perto."],
    [
      "a failed list",
      { tipo: "erro", mensagem: "Erro no servidor. Tente novamente." },
      "Não foi possível carregar as demandas.",
    ],
  ])(
    "a refreshing refusal followed by %s still explains the refusal in the focused summary",
    async (_nome, recarga, textoDaLista) => {
      const mensagem =
        "A demanda escolhida não pode mais ser unida a esta. Escolha outra da lista atualizada.";
      mocks.unirDemandas.mockResolvedValue({
        tipo: "erro",
        causa: "campo",
        mensagem: "Revise o campo indicado.",
        campos: { origemId: mensagem },
        atualizar: true,
      });
      mocks.buscarCandidatasUniao.mockResolvedValueOnce(lista(A, B)).mockResolvedValue(recarga);
      const { user } = await abrir();
      await escolherEConfirmar(user, /Rua B, 5/);

      await user.click(unir());

      expect(await screen.findByText(textoDaLista)).toBeTruthy();
      expect(screen.queryByRole("radio")).toBeNull();
      // The reloaded list is an urgent update; the action's answer (the summary) commits later
      // in its transition, so the summary is awaited, not queried right after the list.
      const resumo = await avisoAsync(`Revise o campo indicado. ${mensagem}`);
      expect(within(resumo).getByText(mensagem)).toBeTruthy();
      // Once, outside any live region: the focus on the summary is the one announcement.
      expect(screen.getAllByText(mensagem)).toHaveLength(1);
      expect(resumo.closest("[aria-live]")).toBeNull();
      expect(screen.getByText(mensagem).closest('[role="alert"], [role="status"]')).toBeNull();
      await waitFor(() => expect(document.activeElement).toBe(resumo));
    },
  );

  it("sends the current id, the chosen id and both versions, and nothing else", async () => {
    const { user } = await abrir();
    await escolherEConfirmar(user, /Rua B, 5/);

    await user.click(unir());

    await waitFor(() => expect(mocks.unirDemandas).toHaveBeenCalledTimes(1));
    const dados = mocks.unirDemandas.mock.calls[0][1] as FormData;
    expect(Object.fromEntries(dados.entries())).toEqual({
      demandaId: "42",
      versao: "v1",
      busca: "",
      versaoOrigem: "o7",
      origemId: "7",
      confirmacao: "sim",
    });
  });

  it("sends the search text of the list the choice came from, so the server can check it was offered", async () => {
    const { user } = await abrir();
    await screen.findAllByRole("radio");
    mocks.buscarCandidatasUniao.mockResolvedValue(lista(B));
    await user.type(screen.getByLabelText("Buscar por endereço ou número"), "9{Enter}");
    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(1));
    await user.click(screen.getByRole("radio"));
    await user.click(caixa());

    await user.click(unir());

    await waitFor(() => expect(mocks.unirDemandas).toHaveBeenCalledTimes(1));
    const dados = mocks.unirDemandas.mock.calls[0][1] as FormData;
    expect(dados.get("busca")).toBe("9");
    expect(dados.get("origemId")).toBe("9");
    expect(dados.getAll("versaoOrigem")).toEqual(["o9"]);
  });

  it("after a refresh, sends the version the reloaded list has for the choice", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "conflito",
      mensagem: "Esta demanda mudou enquanto você editava.",
      campos: {},
      atualizar: true,
    });
    mocks.buscarCandidatasUniao
      .mockResolvedValueOnce(lista(A, B))
      .mockResolvedValue(lista({ ...A, versao: "o8" }, B));
    const { user } = await abrir();
    await escolherEConfirmar(user, /Rua B, 5/);
    await user.click(unir());
    await waitFor(() => expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(2));
    // The form was reset and the choice dropped: it is picked and confirmed again.
    await escolherEConfirmar(user, /Rua B, 5/);

    await user.click(unir());

    await waitFor(() => expect(mocks.unirDemandas).toHaveBeenCalledTimes(2));
    expect((mocks.unirDemandas.mock.calls[1][1] as FormData).get("versaoOrigem")).toBe("o8");
  });

  it("success closes the dialog, says it in a toast and refocuses the trigger", async () => {
    const { user, gatilho } = await abrir();
    await escolherEConfirmar(user, /Rua B, 5/);

    await user.click(unir());

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.avisarSucesso).toHaveBeenCalledWith(SUCESSO.tipo === "sucesso" ? SUCESSO.mensagem : "", {
      id: "acao-demanda",
    });
    expect(document.activeElement).toBe(gatilho);
    expect(screen.queryByText(/Demandas unidas/)).toBeNull();
  });

  it("a conflict stays in the dialog, focused in the summary, and reloads the candidates", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "conflito",
      mensagem: "Esta demanda mudou enquanto você editava.",
      campos: {},
      atualizar: true,
    });
    const { user } = await abrir();
    await escolherEConfirmar(user, /Rua B, 5/);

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
    await escolherEConfirmar(user, /Rua B, 5/);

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
      atualizar: true,
    });
    // The reload lists B first, so the test can tell the reloaded radios from the first ones.
    mocks.buscarCandidatasUniao.mockResolvedValueOnce(lista(A, B)).mockResolvedValue(lista(B, A));
    const { user } = await abrir();
    await escolherEConfirmar(user, /Rua B, 5/);

    await user.click(unir());

    const erro = await screen.findByText("Escolha uma das demandas da lista.");
    await waitFor(() =>
      expect(screen.getAllByRole("radio")[0]).toBe(screen.getByRole("radio", { name: /Demanda 9/ })),
    );
    const primeira = screen.getAllByRole("radio")[0];
    await waitFor(() => expect(primeira.getAttribute("aria-invalid")).toBe("true"));
    expect(primeira.getAttribute("aria-describedby")).toBe(erro.id);
    expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(2);
    const resumo = aviso("Revise o campo indicado. Escolha uma das demandas da lista.");
    expect(resumo.textContent).toContain("Revise o campo indicado.");
    // Real focus: after the reload (which unmounted and remounted the radios) it is on the summary.
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(document.activeElement?.isConnected).toBe(true);
    expect(document.activeElement).not.toBe(document.body);
  });

  it("choosing another candidate clears the field error and its summary", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "campo",
      mensagem: "Revise o campo indicado.",
      campos: { origemId: "Escolha uma das demandas da lista." },
      atualizar: true,
    });
    const { user } = await abrir();
    await escolherEConfirmar(user, /Rua B, 5/);
    await user.click(unir());
    await screen.findByText("Escolha uma das demandas da lista.");
    await waitFor(() => expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(2));
    await screen.findAllByRole("radio");

    await user.click(screen.getByRole("radio", { name: /Demanda 9/ }));

    expect(screen.queryByText("Escolha uma das demandas da lista.")).toBeNull();
    expect(screen.queryByRole("group", { name: /Revise o campo indicado/ })).toBeNull();
    for (const radio of screen.getAllByRole("radio")) {
      expect(radio.getAttribute("aria-invalid")).toBeNull();
      expect(radio.getAttribute("aria-describedby")).toBeNull();
    }
  });

  it("a demanda that becomes closed while the dialog is open keeps it open and says 'Demanda encerrada.'", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<UnirDemandas {...PROPS} />);
    await user.click(screen.getByRole("button", { name: "Unir com outra demanda" }));
    await escolher(user, /Rua B, 5/);

    rerender(<UnirDemandas {...PROPS} encerrada descritoPor="aviso" />);

    expect(screen.getByRole("dialog", { name: "Unir com outra demanda" })).toBeTruthy();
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

  it("a general answer that asks for a refresh reloads the candidates", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "geral",
      mensagem: "Uma das demandas foi encerrada enquanto você editava.",
      campos: {},
      atualizar: true,
    });
    // The reload lists B first, so the test can wait for the reloaded radios themselves.
    mocks.buscarCandidatasUniao.mockResolvedValueOnce(lista(A, B)).mockResolvedValue(lista(B, A));
    const { user } = await abrir();
    await escolherEConfirmar(user, /Rua B, 5/);

    await user.click(unir());

    const resumo = await screen.findByRole("group", {
      name: "Uma das demandas foi encerrada enquanto você editava.",
    });
    await waitFor(() =>
      expect(screen.getAllByRole("radio")[0]).toBe(screen.getByRole("radio", { name: /Demanda 9/ })),
    );
    expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(document.activeElement).toBe(resumo));
  });

  it("an answer that asks for no refresh is shown as the action returned it, without reloading", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "geral",
      mensagem: "Demanda encerrada.",
      campos: {},
    });
    const { user } = await abrir();
    await escolherEConfirmar(user, /Rua B, 5/);

    await user.click(unir());

    expect((await screen.findByRole("group", { name: "Demanda encerrada." })).textContent).toBe(
      "Demanda encerrada.",
    );
    expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(1);
  });

  it.each<[string, EstadoUniao, string]>([
    [
      "a refusal on the choice without refresh",
      {
        tipo: "erro",
        causa: "campo",
        mensagem: "Revise o campo indicado.",
        campos: { origemId: "Mensagem do bloqueio." },
      },
      "Mensagem do bloqueio.",
    ],
    [
      "a general failure",
      { tipo: "erro", causa: "geral", mensagem: "Erro no servidor. Tente novamente.", campos: {} },
      "Erro no servidor. Tente novamente.",
    ],
  ])(
    "after %s, the choice, the box and the preview are cleared like the reset form, and the error stays",
    async (_nome, resposta, mensagem) => {
      mocks.unirDemandas.mockResolvedValue(resposta);
      const { user } = await abrir();
      await escolherEConfirmar(user, /Rua B, 5/);

      await user.click(unir());

      expect(await screen.findByText(mensagem)).toBeTruthy();
      await waitFor(() => expect(screen.queryByText(/Resultado:/)).toBeNull());
      expect((screen.getAllByRole("radio") as HTMLInputElement[]).some((o) => o.checked)).toBe(false);
      expect(screen.queryByRole("checkbox")).toBeNull();
      expect(unir().disabled).toBe(true);
      expect(screen.getByText(mensagem)).toBeTruthy();
      expect(mocks.buscarCandidatasUniao).toHaveBeenCalledTimes(1);

      // Choosing again starts unconfirmed.
      await user.click(screen.getByRole("radio", { name: /Rua B, 5/ }));
      expect(caixa().checked).toBe(false);
      expect(unir().disabled).toBe(true);
    },
  );

  it("starts clean every time it opens (no old error, no old choice)", async () => {
    mocks.unirDemandas.mockResolvedValue({
      tipo: "erro",
      causa: "geral",
      mensagem: "Erro no servidor. Tente novamente.",
      campos: {},
    });
    const { user } = await abrir();
    await escolherEConfirmar(user, /Rua B, 5/);
    await user.click(unir());
    await screen.findByText("Erro no servidor. Tente novamente.");

    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Unir com outra demanda" }));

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
    await escolherEConfirmar(user, /Rua B, 5/);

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
