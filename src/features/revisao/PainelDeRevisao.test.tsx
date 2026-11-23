import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CandidataRevisao } from "@/server/painel/dominio";

import { AvisosRevisao } from "./AvisosRevisao";
import type { EstadoRevisao } from "./estado";
import { PainelDeRevisao, type CandidataDaTela, type PainelDeRevisaoProps } from "./PainelDeRevisao";

const mocks = vi.hoisted(() => ({ decidirRevisao: vi.fn(), replace: vi.fn() }));

vi.mock("./actions", () => ({ decidirRevisao: mocks.decidirRevisao }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  usePathname: () => "/revisao/5",
}));

const BURACO = { id: 1, codigo: "BURACO", nome: "Buraco" };

function candidata(id: number, extra: Partial<CandidataRevisao> = {}): CandidataDaTela {
  return {
    dias: 3,
    candidata: {
      demanda: {
        id,
        categoria: BURACO,
        status: "ABERTA",
        relatos: 2,
        criadoEm: "2026-11-01T10:00:00Z",
        endereco: `Rua ${id}, 1`,
      },
      scoreFinal: 0.8,
      distanciaMetros: 20,
      raioMetros: 40,
      imagens: [],
      ...extra,
    },
  };
}

const SUCESSO: EstadoRevisao = {
  tipo: "sucesso",
  mensagem: "Ocorrência associada à demanda 12.",
  demandaId: 12,
};
const CONFLITO: EstadoRevisao = {
  tipo: "erro",
  causa: "conflito",
  mensagem: "Outra pessoa já decidiu esta ocorrência.",
  campos: {},
};
const erro = (
  causa: "campo" | "geral",
  mensagem: string,
  campos: Record<string, string> = {},
): EstadoRevisao => ({ tipo: "erro", causa, mensagem, campos });

beforeEach(() => {
  mocks.decidirRevisao.mockReset().mockResolvedValue(SUCESSO);
  mocks.replace.mockReset();
});

function montar(props: Partial<PainelDeRevisaoProps> = {}) {
  const user = userEvent.setup();
  const resultado = render(
    <AvisosRevisao>
      <PainelDeRevisao
        ocorrenciaId={5}
        candidatas={[candidata(12)]}
        proximoHref="/revisao/6"
        {...props}
      />
    </AvisosRevisao>,
  );
  return { user, ...resultado };
}

const associar = () => screen.getByRole("button", { name: /É o mesmo problema/ });
const diferentes = () => screen.getByRole("button", { name: /São problemas diferentes/ });
// A notice group is named by its message (`aria-labelledby`), so the name IS the text.
const aviso = (mensagem: string) => screen.getByRole("group", { name: mensagem });
const MSG_SUCESSO = "Ocorrência associada à demanda 12.";
const MSG_CONFLITO = "Outra pessoa já decidiu esta ocorrência.";

function dadosEnviados(chamada = 0): Record<string, FormDataEntryValue> {
  const dados = mocks.decidirRevisao.mock.calls[chamada][1] as FormData;
  return Object.fromEntries(dados.entries());
}

describe("PainelDeRevisao: candidates", () => {
  it("one candidate is shown directly, with no selector", () => {
    montar();

    expect(screen.getByRole("article", { name: "Candidata: demanda 12" })).toBeTruthy();
    expect(screen.queryByText(/Candidata \d+ de/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Próxima candidata" })).toBeNull();
  });

  it("N >= 2 shows 'Candidata i de N' and moves between candidates with the buttons", async () => {
    const { user } = montar({ candidatas: [candidata(12), candidata(13), candidata(14)] });

    expect(screen.getByText("Candidata 1 de 3")).toBeTruthy();
    expect(screen.getByRole("article", { name: "Candidata: demanda 12" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Candidata anterior" }).getAttribute("aria-disabled")).toBe("true");

    await user.click(screen.getByRole("button", { name: "Próxima candidata" }));
    expect(screen.getByText("Candidata 2 de 3")).toBeTruthy();
    expect(screen.getByRole("article", { name: "Candidata: demanda 13" })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Próxima candidata" }));
    expect(screen.getByText("Candidata 3 de 3")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Próxima candidata" }).getAttribute("aria-disabled")).toBe("true");
    await user.click(screen.getByRole("button", { name: "Próxima candidata" }));
    expect(screen.getByText("Candidata 3 de 3")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Candidata anterior" }));
    expect(screen.getByText("Candidata 2 de 3")).toBeTruthy();
  });

  it("zero candidates says the system could not compare and offers only 'Criar nova demanda'", () => {
    montar({ candidatas: [] });

    expect(screen.getByText("O sistema não conseguiu comparar esta ocorrência.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Criar nova demanda" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /É o mesmo problema/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /São problemas diferentes/ })).toBeNull();
    expect(screen.queryByRole("article")).toBeNull();
  });
});

describe("PainelDeRevisao: associate", () => {
  it("sends the decision, the occurrence and the SELECTED candidate, and nothing else", async () => {
    const { user } = montar({ candidatas: [candidata(12), candidata(13)] });
    await user.click(screen.getByRole("button", { name: "Próxima candidata" }));

    await user.click(associar());

    await waitFor(() => expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1));
    expect(dadosEnviados()).toEqual({ decisao: "ASSOCIAR", ocorrenciaId: "5", demandaId: "13" });
  });

  it("success shows the notice with a link to the demanda, focused, and moves to the next item", async () => {
    const { user } = montar();

    await user.click(associar());

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/revisao/6"));
    const resumo = aviso(MSG_SUCESSO);
    expect(resumo.textContent).toContain("Ocorrência associada à demanda 12.");
    expect(within(resumo).getByRole("link", { name: "Ver demanda 12" }).getAttribute("href")).toBe("/demandas/12");
    // Named by its message, not by a bare "Aviso" label.
    expect(resumo.getAttribute("aria-label")).toBeNull();
    expect(document.getElementById(resumo.getAttribute("aria-labelledby") ?? "")?.textContent).toBe(MSG_SUCESSO);
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    // One announcement: a focused group, not also a live region.
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("goes to the queue root when there is no next item", async () => {
    const { user } = montar({ proximoHref: "/revisao" });

    await user.click(associar());

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/revisao"));
  });
});

describe("PainelDeRevisao: create a new demanda", () => {
  it("'São problemas diferentes' sends 'not associate' without a candidate", async () => {
    const { user } = montar();

    await user.click(diferentes());

    await waitFor(() => expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1));
    expect(dadosEnviados()).toEqual({ decisao: "NAO_ASSOCIAR", ocorrenciaId: "5" });
  });

  it("with zero candidates 'Criar nova demanda' sends 'not associate'", async () => {
    mocks.decidirRevisao.mockResolvedValue({
      tipo: "sucesso",
      mensagem: "Nova demanda 77 criada a partir da ocorrência.",
      demandaId: 77,
    });
    const { user } = montar({ candidatas: [] });

    await user.click(screen.getByRole("button", { name: "Criar nova demanda" }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/revisao/6"));
    expect(dadosEnviados()).toEqual({ decisao: "NAO_ASSOCIAR", ocorrenciaId: "5" });
    expect(aviso("Nova demanda 77 criada a partir da ocorrência.").textContent).toContain(
      "Nova demanda 77 criada a partir da ocorrência.",
    );
    expect(screen.getByRole("link", { name: "Ver demanda 77" })).toBeTruthy();
  });
});

describe("PainelDeRevisao: conflict (someone else decided)", () => {
  it("shows the notice (no demanda link) and moves on", async () => {
    mocks.decidirRevisao.mockResolvedValue(CONFLITO);
    const { user } = montar();

    await user.click(associar());

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/revisao/6"));
    const resumo = aviso(MSG_CONFLITO);
    expect(resumo.textContent).toBe("Outra pessoa já decidiu esta ocorrência.");
    expect(within(resumo).queryByRole("link")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("PainelDeRevisao: failures", () => {
  it("a general failure stays on the item, focused, once, and nothing moves on", async () => {
    mocks.decidirRevisao.mockResolvedValue(erro("geral", "Erro no servidor. Tente novamente."));
    const { user } = montar();

    await user.click(associar());

    const resumo = await screen.findByRole("group", { name: "Erro no servidor. Tente novamente." });
    expect(resumo.textContent).toBe("Erro no servidor. Tente novamente.");
    expect(resumo.getAttribute("aria-label")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(screen.getAllByText("Erro no servidor. Tente novamente.")).toHaveLength(1);
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(associar().getAttribute("aria-disabled")).toBeNull();
  });

  it("the user can try again after a failure", async () => {
    mocks.decidirRevisao
      .mockResolvedValueOnce(erro("geral", "Erro no servidor. Tente novamente."))
      .mockResolvedValueOnce(SUCESSO);
    const { user } = montar();

    await user.click(associar());
    await screen.findByText("Erro no servidor. Tente novamente.");
    await user.click(associar());

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledTimes(1));
    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(2);
  });

  it("a field error shows on the selector, wired for assistive tech, and choosing again clears it", async () => {
    mocks.decidirRevisao.mockResolvedValue(
      erro("campo", "Revise o campo indicado.", { demandaId: "Escolha uma das candidatas da lista." }),
    );
    const { user } = montar({ candidatas: [candidata(12), candidata(13)] });

    await user.click(associar());

    const texto = await screen.findByText("Escolha uma das candidatas da lista.");
    expect(screen.getByRole("group", { name: "Candidatas" }).getAttribute("aria-describedby")).toBe(texto.id);
    expect(screen.getByRole("group", { name: "Revise o campo indicado." }).textContent).toBe(
      "Revise o campo indicado.",
    );
    // The button that triggered the error is described by it too.
    expect(associar().getAttribute("aria-describedby")).toBe(texto.id);

    await user.click(screen.getByRole("button", { name: "Próxima candidata" }));

    expect(screen.queryByText("Escolha uma das candidatas da lista.")).toBeNull();
    expect(screen.queryByRole("group", { name: "Revise o campo indicado." })).toBeNull();
    expect(associar().getAttribute("aria-describedby")).toBeNull();
    expect(screen.getByRole("group", { name: "Candidatas" }).getAttribute("aria-describedby")).toBeNull();
  });
});

describe("PainelDeRevisao: double submit guard", () => {
  it("while sending, the clicked button is busy, the other is disabled and more clicks send nothing", async () => {
    let concluir: (estado: EstadoRevisao) => void = () => undefined;
    mocks.decidirRevisao.mockReturnValue(
      new Promise<EstadoRevisao>((resolve) => {
        concluir = resolve;
      }),
    );
    const { user } = montar();

    await user.click(associar());
    await waitFor(() => expect(associar().getAttribute("aria-busy")).toBe("true"));
    expect(diferentes().getAttribute("aria-disabled")).toBe("true");
    await user.click(associar());
    await user.click(associar());
    await user.click(diferentes());

    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);

    concluir(SUCESSO);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledTimes(1));
  });

  it("two submits fired in the same tick send one decision (the guard persists after success)", async () => {
    montar({ candidatas: [candidata(12), candidata(13)] });
    const formulario = associar().closest("form") as HTMLFormElement;
    const outro = diferentes().closest("form") as HTMLFormElement;

    act(() => {
      fireEvent.submit(formulario);
      fireEvent.submit(formulario);
      fireEvent.submit(outro);
    });

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledTimes(1));
    // Let any queued action run before counting.
    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);
    expect(mocks.replace).toHaveBeenCalledTimes(1);
  });

  it("after a conflict a late second submit is not sent either", async () => {
    mocks.decidirRevisao.mockResolvedValue(CONFLITO);
    montar();
    const formulario = associar().closest("form") as HTMLFormElement;

    act(() => {
      fireEvent.submit(formulario);
      fireEvent.submit(formulario);
    });

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });
    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);
  });

  it("after a decision both buttons stay blocked while the screen moves on", async () => {
    const { user } = montar();

    await user.click(associar());
    await waitFor(() => expect(mocks.replace).toHaveBeenCalled());
    await waitFor(() => expect(associar().getAttribute("aria-disabled")).toBe("true"));
    expect(diferentes().getAttribute("aria-disabled")).toBe("true");
    await user.click(associar());
    await user.click(diferentes());

    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);
  });
});
