import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MENSAGEM_RESULTADO_INCERTO } from "@/server/api/falhas";

import { AcoesOcorrencia, type AcoesOcorrenciaProps } from "./AcoesOcorrencia";
import { AvisosOcorrencias } from "./AvisosOcorrencias";
import type { EstadoOcorrencia } from "./estado";

const mocks = vi.hoisted(() => ({ separarOcorrencia: vi.fn(), corrigirCategoriaOcorrencia: vi.fn() }));

vi.mock("./actions", () => ({
  separarOcorrencia: mocks.separarOcorrencia,
  corrigirCategoriaOcorrencia: mocks.corrigirCategoriaOcorrencia,
}));

const PROPS: AcoesOcorrenciaProps = {
  demandaId: 42,
  ocorrenciaId: 13,
  versao: "v1",
  encerrada: false,
  unica: false,
  categoriaAtualId: 1,
  categorias: [
    { id: 1, codigo: "BURACO", nome: "Buraco" },
    { id: 2, codigo: "ESGOTO", nome: "Esgoto" },
    { id: 4, codigo: "DEJETO", nome: "Dejeto" },
  ],
  descritoPor: "aviso",
};

const SEPARADA: EstadoOcorrencia = {
  tipo: "sucesso",
  mensagem: "Ocorrência separada na nova demanda 77.",
  demandaNovaId: 77,
};
const CORRIGIDA: EstadoOcorrencia = {
  tipo: "sucesso",
  mensagem: "Categoria corrigida para Esgoto. A ocorrência saiu desta demanda e passa de novo pelo agrupamento automático.",
};
const erro = (
  causa: "campo" | "conflito" | "geral",
  mensagem: string,
  campos: Record<string, string> = {},
): EstadoOcorrencia => ({ tipo: "erro", causa, mensagem, campos });
/** The action's answer for an unknown outcome: flagged, not recognized by its text. */
const INCERTO: EstadoOcorrencia = {
  tipo: "erro",
  causa: "geral",
  mensagem: MENSAGEM_RESULTADO_INCERTO,
  campos: {},
  incerto: true,
};
/** The notice names the occurrence (PROPS.ocorrenciaId) whose change to check (W7-10). */
const AVISO_INCERTO = `Ocorrência 13: ${MENSAGEM_RESULTADO_INCERTO}`;

beforeEach(() => {
  mocks.separarOcorrencia.mockReset().mockResolvedValue(SEPARADA);
  mocks.corrigirCategoriaOcorrencia.mockReset().mockResolvedValue(CORRIGIDA);
});

function Cena(props: Partial<AcoesOcorrenciaProps>) {
  return (
    <AvisosOcorrencias>
      <AcoesOcorrencia {...PROPS} {...props} />
    </AvisosOcorrencias>
  );
}

function montar(props: Partial<AcoesOcorrenciaProps> = {}) {
  const user = userEvent.setup();
  const resultado = render(<Cena {...props} />);
  return { user, ...resultado };
}

const gatilhoSeparar = () => screen.getByRole("button", { name: "Separar em nova demanda" });
const gatilhoCategoria = () => screen.getByRole("button", { name: "Corrigir categoria" });
// Notice and summary groups are named by their message (`aria-labelledby`), so the name is the text.
const aviso = (nome: string | RegExp) => screen.getByRole("group", { name: nome });
// For a notice that commits with the action's answer, after something that may commit first.
const avisoAsync = (nome: string | RegExp) => screen.findByRole("group", { name: nome });
const confirmar = () =>
  // While sending the name gains a visually hidden "Enviando…", hence the pattern.
  screen.getAllByRole("button", { name: /Separar em nova demanda/ }).find((b) => b.getAttribute("type") === "submit") as HTMLButtonElement;
const salvar = () => screen.getByRole("button", { name: /Salvar categoria/ }) as HTMLButtonElement;

async function abrirSeparar() {
  const ctx = montar();
  await ctx.user.click(gatilhoSeparar());
  return ctx;
}

async function abrirCategoria(props: Partial<AcoesOcorrenciaProps> = {}) {
  const ctx = montar(props);
  await ctx.user.click(gatilhoCategoria());
  return ctx;
}

describe("AcoesOcorrencia: separar dialog", () => {
  it("opens a labelled confirmation dialog that explains what happens", async () => {
    await abrirSeparar();

    const dialogo = screen.getByRole("dialog", { name: "Separar em nova demanda" });
    expect(dialogo.textContent).toContain(
      "Esta ocorrência sai da demanda 42 e passa a ser uma nova demanda, aberta, na posição dela.",
    );
    expect(mocks.separarOcorrencia).not.toHaveBeenCalled();
  });

  it("Cancelar closes it without calling the action", async () => {
    const { user } = await abrirSeparar();

    await user.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.separarOcorrencia).not.toHaveBeenCalled();
  });

  it("Escape closes it and returns focus to the trigger", async () => {
    const { user } = await abrirSeparar();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(gatilhoSeparar());
  });

  it("sends the demanda, the occurrence and the version, and nothing else", async () => {
    const { user } = await abrirSeparar();

    await user.click(confirmar());

    await waitFor(() => expect(mocks.separarOcorrencia).toHaveBeenCalledTimes(1));
    const dados = mocks.separarOcorrencia.mock.calls[0][1] as FormData;
    expect(Object.fromEntries(dados.entries())).toEqual({ demandaId: "42", ocorrenciaId: "13", versao: "v1" });
  });

  it("success closes the dialog and shows the notice with a link to the new demanda, focused", async () => {
    const { user } = await abrirSeparar();

    await user.click(confirmar());

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const resumo = await avisoAsync("Ocorrência separada na nova demanda 77.");
    expect(resumo.getAttribute("aria-label")).toBeNull();
    expect(resumo.textContent).toContain("Ocorrência separada na nova demanda 77.");
    expect(screen.getByRole("link", { name: "Ver nova demanda 77" }).getAttribute("href")).toBe("/demandas/77");
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    // One announcement: a focused group, not also a live region.
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("there is no notice before anything succeeded", () => {
    montar();

    expect(screen.queryByRole("group", { name: /Ocorrência separada|Categoria corrigida/ })).toBeNull();
  });

  it("a conflict stays in the dialog, focused in the summary", async () => {
    mocks.separarOcorrencia.mockResolvedValue(
      erro("conflito", "Esta demanda mudou enquanto você editava."),
    );
    const { user } = await abrirSeparar();

    await user.click(confirmar());

    // Named by both paragraphs: the message and the complement.
    const resumo = await screen.findByRole("group", {
      name: "Esta demanda mudou enquanto você editava. Os dados foram atualizados. Revise e tente de novo.",
    });
    expect(resumo.textContent).toContain("Esta demanda mudou enquanto você editava.");
    expect(resumo.textContent).toContain("Os dados foram atualizados.");
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Ver nova demanda/ })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("another failure shows the text the action returned, once", async () => {
    mocks.separarOcorrencia.mockResolvedValue(erro("geral", "Erro no servidor. Tente novamente."));
    const { user } = await abrirSeparar();

    await user.click(confirmar());

    expect((await screen.findByRole("group", { name: "Erro no servidor. Tente novamente." })).textContent).toBe(
      "Erro no servidor. Tente novamente.",
    );
    expect(screen.getAllByText("Erro no servidor. Tente novamente.")).toHaveLength(1);
  });

  it("starts clean every time it opens (no old error)", async () => {
    mocks.separarOcorrencia.mockResolvedValue(erro("geral", "Erro no servidor. Tente novamente."));
    const { user } = await abrirSeparar();
    await user.click(confirmar());
    await screen.findByText("Erro no servidor. Tente novamente.");

    await user.keyboard("{Escape}");
    await user.click(gatilhoSeparar());

    expect(screen.queryByRole("group", { name: "Erro no servidor. Tente novamente." })).toBeNull();
  });

  it("while sending, the button is busy, more clicks send nothing and Escape does not close", async () => {
    let concluir: (estado: EstadoOcorrencia) => void = () => undefined;
    mocks.separarOcorrencia.mockReturnValue(
      new Promise<EstadoOcorrencia>((resolve) => {
        concluir = resolve;
      }),
    );
    const { user } = await abrirSeparar();

    await user.click(confirmar());
    await waitFor(() => expect(confirmar().getAttribute("aria-busy")).toBe("true"));
    await user.click(confirmar());
    await user.click(confirmar());
    await user.keyboard("{Escape}");

    expect(mocks.separarOcorrencia).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("dialog")).toBeTruthy();

    concluir(SEPARADA);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.separarOcorrencia).toHaveBeenCalledTimes(1);
    expect((await avisoAsync(/nova demanda 77/)).textContent).toContain("nova demanda 77");
  });

  it("a demanda that becomes closed while the dialog is open keeps it open and says so", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Cena />);
    await user.click(gatilhoSeparar());

    rerender(<Cena encerrada />);

    expect(screen.getByRole("dialog")).toBeTruthy();
    const resumo = await screen.findByRole("group", { name: "Demanda encerrada." });
    expect(resumo.textContent).toBe("Demanda encerrada.");
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(confirmar().disabled).toBe(false);
    expect(confirmar().getAttribute("aria-disabled")).toBe("true");
    await user.click(confirmar());
    expect(mocks.separarOcorrencia).not.toHaveBeenCalled();
  });

  it("a demanda that is left with one occurrence while the dialog is open says so and blocks the split", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Cena />);
    await user.click(gatilhoSeparar());

    rerender(<Cena unica />);

    expect(
      (
        await screen.findByRole("group", {
          name: "Esta é a única ocorrência da demanda e não pode ser separada.",
        })
      ).textContent,
    ).toBe("Esta é a única ocorrência da demanda e não pode ser separada.");
    expect(confirmar().getAttribute("aria-disabled")).toBe("true");
  });
});

describe("AcoesOcorrencia: unknown outcome (WD7)", () => {
  /** The list around the card: the refresh may drop the card that sent the change. */
  function Lista({ comCartao }: { comCartao: boolean }) {
    return <AvisosOcorrencias>{comCartao ? <AcoesOcorrencia {...PROPS} /> : null}</AvisosOcorrencias>;
  }

  const acoes = [
    {
      nome: "separar",
      mock: mocks.separarOcorrencia,
      enviar: async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(gatilhoSeparar());
        await user.click(confirmar());
      },
    },
    {
      nome: "corrigir categoria",
      mock: mocks.corrigirCategoriaOcorrencia,
      enviar: async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(gatilhoCategoria());
        await user.click(screen.getByRole("button", { name: "Esgoto" }));
        await user.click(salvar());
      },
    },
  ];

  const fechados = () => {
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("region", { name: "Corrigir categoria desta ocorrência" })).toBeNull();
  };

  it.each(acoes)(
    "$nome: closes, and the notice around the list says it once, focused, and outlives the card",
    async ({ mock, enviar }) => {
      mock.mockResolvedValue(INCERTO);
      const user = userEvent.setup();
      const { rerender } = render(<Lista comCartao />);

      await enviar(user);

      await waitFor(fechados);
      const resumo = await avisoAsync(AVISO_INCERTO);
      expect(resumo.textContent).toBe(AVISO_INCERTO);
      await waitFor(() => expect(document.activeElement).toBe(resumo));
      // No inline summary besides the notice, and one announcement.
      expect(screen.getAllByText(AVISO_INCERTO)).toHaveLength(1);
      expect(screen.queryByText(MENSAGEM_RESULTADO_INCERTO)).toBeNull();
      expect(resumo.className).toContain("text-erro-ink");
      expect(screen.queryByRole("alert")).toBeNull();
      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.queryByRole("link")).toBeNull();

      rerender(<Lista comCartao={false} />);

      expect(aviso(AVISO_INCERTO)).toBe(resumo);
      expect(document.activeElement).toBe(resumo);
      expect(mock).toHaveBeenCalledTimes(1);
    },
  );

  it.each(acoes)(
    "$nome: the same text without the flag is an ordinary failure, kept in place",
    async ({ mock, enviar }) => {
      // The screen keys on `incerto`, not on the message: this answer stays where it was sent.
      mock.mockResolvedValue(erro("geral", MENSAGEM_RESULTADO_INCERTO));
      const user = userEvent.setup();
      render(<Lista comCartao />);

      await enviar(user);

      const resumo = await avisoAsync(MENSAGEM_RESULTADO_INCERTO);
      expect(screen.queryByText(AVISO_INCERTO)).toBeNull();
      // Still open, with the summary inside it (not the notice around the list).
      const aberto =
        screen.queryByRole("dialog") ?? screen.getByRole("region", { name: "Corrigir categoria desta ocorrência" });
      expect(aberto.contains(resumo)).toBe(true);
    },
  );

  it.each(acoes)(
    "$nome: the answer that arrives after the card left the list is still shown",
    async ({ mock, enviar }) => {
      let concluir: (estado: EstadoOcorrencia) => void = () => undefined;
      mock.mockReturnValue(
        new Promise<EstadoOcorrencia>((resolve) => {
          concluir = resolve;
        }),
      );
      const user = userEvent.setup();
      const { rerender } = render(<Lista comCartao />);
      await enviar(user);
      await waitFor(() => expect(mock).toHaveBeenCalledTimes(1));

      rerender(<Lista comCartao={false} />);
      await act(async () => {
        concluir(INCERTO);
      });

      const resumo = await avisoAsync(AVISO_INCERTO);
      await waitFor(() => expect(document.activeElement).toBe(resumo));
    },
  );

  it.each(acoes)("$nome: reopening starts clean", async ({ mock, enviar }) => {
    mock.mockResolvedValue(INCERTO);
    const user = userEvent.setup();
    render(<Lista comCartao />);
    await enviar(user);
    await waitFor(fechados);
    await avisoAsync(AVISO_INCERTO);

    await user.click(gatilhoSeparar());

    expect(screen.getByRole("dialog").textContent).not.toContain(MENSAGEM_RESULTADO_INCERTO);
    expect(screen.getAllByText(AVISO_INCERTO)).toHaveLength(1);
  });
});

describe("AcoesOcorrencia: disabled states (AC-20, A12)", () => {
  it("a closed demanda disables both actions (still focusable) and points at the notice", async () => {
    const { user } = montar({ encerrada: true });

    for (const botao of [gatilhoSeparar(), gatilhoCategoria()] as HTMLButtonElement[]) {
      expect(botao.disabled).toBe(false);
      expect(botao.getAttribute("aria-disabled")).toBe("true");
      expect(botao.getAttribute("aria-describedby")).toBe("aviso");
      await user.click(botao);
    }
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Salvar categoria" })).toBeNull();
  });

  it("a single occurrence disables only Separar, with its own reason", async () => {
    const { user } = montar({ unica: true });

    const separar = gatilhoSeparar();
    expect(separar.getAttribute("aria-disabled")).toBe("true");
    expect(separar.getAttribute("aria-describedby")).toBe(screen.getByText("Única ocorrência da demanda.").id);
    await user.click(separar);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(gatilhoCategoria().getAttribute("aria-disabled")).toBeNull();
  });

  it("without categories, Corrigir is disabled and says why", async () => {
    const { user } = montar({ categorias: [] });

    const corrigir = gatilhoCategoria();
    expect(corrigir.getAttribute("aria-disabled")).toBe("true");
    expect(corrigir.getAttribute("aria-describedby")).toBe(
      screen.getByText("Categorias indisponíveis no momento.").id,
    );
    await user.click(corrigir);
    expect(screen.queryByRole("button", { name: "Salvar categoria" })).toBeNull();
  });

  it("the closed reason wins over the single-occurrence one", () => {
    montar({ encerrada: true, unica: true });

    expect(gatilhoSeparar().getAttribute("aria-describedby")).toBe("aviso");
    expect(screen.queryByText("Única ocorrência da demanda.")).toBeNull();
  });
});

describe("AcoesOcorrencia: corrigir categoria panel", () => {
  it("opens an embedded panel with the categories as pressed-state buttons, the current one marked", async () => {
    await abrirCategoria();

    expect(gatilhoCategoria().getAttribute("aria-expanded")).toBe("true");
    const painel = screen.getByRole("region", { name: "Corrigir categoria desta ocorrência" });
    const atual = screen.getByRole("button", { name: /Buraco/ });
    expect(atual.getAttribute("aria-pressed")).toBe("true");
    expect(atual.textContent).toContain("(atual)");
    expect(screen.getByRole("button", { name: "Esgoto" }).getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByRole("button", { name: "Dejeto" }).getAttribute("aria-pressed")).toBe("false");
    expect(painel.contains(atual)).toBe(true);
    // Not a dialog, and focus moved into the panel.
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(atual);
  });

  it("'Salvar categoria' is disabled while the choice is the current category", async () => {
    await abrirCategoria();

    expect(salvar().disabled).toBe(true);
    expect(screen.queryByText(/^Com a categoria/)).toBeNull();
  });

  it("choosing another category enables saving and shows the consequence text", async () => {
    const { user } = await abrirCategoria();

    await user.click(screen.getByRole("button", { name: "Esgoto" }));

    expect(screen.getByRole("button", { name: "Esgoto" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: /Buraco/ }).getAttribute("aria-pressed")).toBe("false");
    expect(
      screen.getByText(
        "Com a categoria Esgoto, esta ocorrência sai desta demanda e passa de novo pelo agrupamento automático com demandas de Esgoto.",
      ),
    ).toBeTruthy();
    expect(salvar().disabled).toBe(false);
  });

  it("the preview says the whole demanda moves when the occurrence is the only one", async () => {
    const { user } = await abrirCategoria({ unica: true });

    await user.click(screen.getByRole("button", { name: "Esgoto" }));

    expect(screen.getByText("Com a categoria Esgoto, a demanda inteira passa para Esgoto.")).toBeTruthy();
    expect(screen.queryByText(/esta ocorrência sai desta demanda/)).toBeNull();
  });

  it("going back to the current category disables saving again", async () => {
    const { user } = await abrirCategoria();
    await user.click(screen.getByRole("button", { name: "Esgoto" }));

    await user.click(screen.getByRole("button", { name: /Buraco/ }));

    expect(salvar().disabled).toBe(true);
  });

  it("sends the demanda, the occurrence, the version and the chosen category, and nothing else", async () => {
    const { user } = await abrirCategoria();
    await user.click(screen.getByRole("button", { name: "Dejeto" }));

    await user.click(salvar());

    await waitFor(() => expect(mocks.corrigirCategoriaOcorrencia).toHaveBeenCalledTimes(1));
    const dados = mocks.corrigirCategoriaOcorrencia.mock.calls[0][1] as FormData;
    expect(Object.fromEntries(dados.entries())).toEqual({
      demandaId: "42",
      ocorrenciaId: "13",
      versao: "v1",
      categoriaId: "4",
    });
  });

  it("success closes the panel and shows the notice (without a link)", async () => {
    const { user } = await abrirCategoria();
    await user.click(screen.getByRole("button", { name: "Esgoto" }));

    await user.click(salvar());

    await waitFor(() => expect(screen.queryByRole("region", { name: "Corrigir categoria desta ocorrência" })).toBeNull());
    const resumo = await avisoAsync(/^Categoria corrigida para Esgoto\./);
    expect(resumo.textContent).toContain("Categoria corrigida para Esgoto.");
    expect(screen.queryByRole("link")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(resumo));
  });

  it("success for the only occurrence says the whole demanda moved, and the card stays", async () => {
    const mensagem = "Categoria corrigida para Esgoto. A demanda inteira passou para essa categoria.";
    mocks.corrigirCategoriaOcorrencia.mockResolvedValue({ tipo: "sucesso", mensagem });
    const { user } = await abrirCategoria({ unica: true });
    await user.click(screen.getByRole("button", { name: "Esgoto" }));

    await user.click(salvar());

    await waitFor(() => expect(screen.queryByRole("region", { name: "Corrigir categoria desta ocorrência" })).toBeNull());
    const resumo = await avisoAsync(mensagem);
    expect(resumo.textContent).toBe(mensagem);
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(gatilhoCategoria().getAttribute("aria-expanded")).toBe("false");
    expect(gatilhoSeparar()).toBeTruthy();
  });

  it("a field error shows on the category group, wired for assistive tech, and choosing again clears it", async () => {
    mocks.corrigirCategoriaOcorrencia.mockResolvedValue(
      erro("campo", "Revise o campo indicado.", { categoriaId: "Escolha uma das categorias da lista." }),
    );
    const { user } = await abrirCategoria();
    await user.click(screen.getByRole("button", { name: "Esgoto" }));
    await user.click(salvar());

    const texto = await screen.findByText("Escolha uma das categorias da lista.");
    expect(screen.getByRole("group", { name: "Categorias" }).getAttribute("aria-describedby")).toBe(texto.id);
    const resumo = screen.getByRole("group", { name: "Revise o campo indicado." });
    await waitFor(() => expect(document.activeElement).toBe(resumo));

    await user.click(screen.getByRole("button", { name: "Dejeto" }));

    expect(screen.queryByText("Escolha uma das categorias da lista.")).toBeNull();
    expect(screen.queryByRole("group", { name: "Revise o campo indicado." })).toBeNull();
    expect(screen.getByRole("group", { name: "Categorias" }).getAttribute("aria-describedby")).toBeNull();
  });

  it("a conflict stays in the panel, focused in the summary, nothing is announced twice", async () => {
    mocks.corrigirCategoriaOcorrencia.mockResolvedValue(
      erro("conflito", "Esta demanda mudou enquanto você editava."),
    );
    const { user } = await abrirCategoria();
    await user.click(screen.getByRole("button", { name: "Esgoto" }));

    await user.click(salvar());

    const resumo = await screen.findByRole("group", {
      name: "Esta demanda mudou enquanto você editava. Os dados foram atualizados. Revise e tente de novo.",
    });
    expect(resumo.textContent).toContain("Os dados foram atualizados.");
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(screen.getByRole("region", { name: "Corrigir categoria desta ocorrência" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("Cancelar and Escape close the panel and return focus to the trigger", async () => {
    const { user } = await abrirCategoria();

    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("region", { name: "Corrigir categoria desta ocorrência" })).toBeNull();
    expect(document.activeElement).toBe(gatilhoCategoria());
    expect(mocks.corrigirCategoriaOcorrencia).not.toHaveBeenCalled();

    await user.click(gatilhoCategoria());
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("region", { name: "Corrigir categoria desta ocorrência" })).toBeNull();
    expect(document.activeElement).toBe(gatilhoCategoria());
  });

  it("the trigger toggles the panel", async () => {
    const { user } = await abrirCategoria();

    await user.click(gatilhoCategoria());

    expect(screen.queryByRole("region", { name: "Corrigir categoria desta ocorrência" })).toBeNull();
    expect(gatilhoCategoria().getAttribute("aria-expanded")).toBe("false");
  });

  it("while sending, the save button is busy, more clicks send nothing and the panel stays", async () => {
    let concluir: (estado: EstadoOcorrencia) => void = () => undefined;
    mocks.corrigirCategoriaOcorrencia.mockReturnValue(
      new Promise<EstadoOcorrencia>((resolve) => {
        concluir = resolve;
      }),
    );
    const { user } = await abrirCategoria();
    await user.click(screen.getByRole("button", { name: "Esgoto" }));

    await user.click(salvar());
    await waitFor(() => expect(salvar().getAttribute("aria-busy")).toBe("true"));
    await user.click(salvar());
    await user.click(salvar());
    await user.keyboard("{Escape}");
    await user.click(gatilhoCategoria());

    expect(mocks.corrigirCategoriaOcorrencia).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("region", { name: "Corrigir categoria desta ocorrência" })).toBeTruthy();

    concluir(CORRIGIDA);
    await waitFor(() => expect(screen.queryByRole("region", { name: "Corrigir categoria desta ocorrência" })).toBeNull());
    expect(mocks.corrigirCategoriaOcorrencia).toHaveBeenCalledTimes(1);
  });

  it("the dialog finishing does not clear the panel's busy state (one flag per widget)", async () => {
    let concluir: (estado: EstadoOcorrencia) => void = () => undefined;
    mocks.corrigirCategoriaOcorrencia.mockReturnValue(
      new Promise<EstadoOcorrencia>((resolve) => {
        concluir = resolve;
      }),
    );
    const { user } = await abrirCategoria();
    await user.click(screen.getByRole("button", { name: "Esgoto" }));
    await user.click(salvar());
    await waitFor(() => expect(salvar().getAttribute("aria-busy")).toBe("true"));

    // The dialog runs and finishes while the panel is still sending.
    await user.click(gatilhoSeparar());
    await user.click(confirmar());
    await waitFor(() => expect(mocks.separarOcorrencia).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    // The panel is still busy: neither Cancelar nor the trigger may close it.
    await user.click(screen.getByRole("button", { name: "Cancelar" }));
    await user.click(gatilhoCategoria());
    expect(screen.getByRole("region", { name: "Corrigir categoria desta ocorrência" })).toBeTruthy();

    concluir(CORRIGIDA);
    await waitFor(() => expect(screen.queryByRole("region", { name: "Corrigir categoria desta ocorrência" })).toBeNull());
  });

  it("a demanda that becomes closed while the panel is open keeps it open and says so", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Cena />);
    await user.click(gatilhoCategoria());
    await user.click(screen.getByRole("button", { name: "Esgoto" }));

    rerender(<Cena encerrada />);

    expect(screen.getByRole("region", { name: "Corrigir categoria desta ocorrência" })).toBeTruthy();
    const resumo = await screen.findByRole("group", { name: "Demanda encerrada." });
    expect(resumo.textContent).toBe("Demanda encerrada.");
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(salvar().getAttribute("aria-disabled")).toBe("true");
    await user.click(salvar());
    expect(mocks.corrigirCategoriaOcorrencia).not.toHaveBeenCalled();
  });
});
