import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { MENSAGEM_RESULTADO_INCERTO } from "@/server/api/falhas";
import type { CandidataRevisao } from "@/server/painel/dominio";

import { AvisosRevisao } from "./AvisosRevisao";
import type { EstadoRevisao } from "./estado";
import { PainelDeRevisao, type CandidataDaTela, type PainelDeRevisaoProps } from "./PainelDeRevisao";

const mocks = vi.hoisted(() => ({
  decidirRevisao: vi.fn(),
  replace: vi.fn(),
  pathname: { atual: "/revisao/5" },
}));

vi.mock("./actions", () => ({ decidirRevisao: mocks.decidirRevisao }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  usePathname: () => mocks.pathname.atual,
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
  mocks.pathname.atual = "/revisao/5";
});

function montar(props: Partial<PainelDeRevisaoProps> = {}) {
  const user = userEvent.setup();
  const resultado = render(
    <AvisosRevisao>
      <PainelDeRevisao
        ocorrenciaId={5}
        rodada={3}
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
// The notice commits after the action's synchronous calls (e.g. `router.replace`) are observed:
// after waiting on those, it is awaited, not queried at once.
const avisoAsync = (mensagem: string) => screen.findByRole("group", { name: mensagem });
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

  it("zero candidates says the system could not compare and offers no candidate decision", () => {
    montar({ candidatas: [] });

    expect(screen.getByText("O sistema não conseguiu comparar esta ocorrência.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Criar nova demanda" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Reprocessar" })).toBeTruthy();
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
    expect(dadosEnviados()).toEqual({
      decisao: "ASSOCIAR",
      ocorrenciaId: "5",
      rodada: "3",
      demandaId: "13",
    });
  });

  it("success shows the notice with a link to the demanda, focused, and moves to the next item", async () => {
    const { user } = montar();

    await user.click(associar());

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/revisao/6"));
    const resumo = await avisoAsync(MSG_SUCESSO);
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
  it("'São problemas diferentes' sends 'new demanda' with the round and without a candidate", async () => {
    const { user } = montar();

    await user.click(diferentes());

    await waitFor(() => expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1));
    expect(dadosEnviados()).toEqual({ decisao: "NOVA_DEMANDA", ocorrenciaId: "5", rodada: "3" });
  });

  it("with zero candidates 'Criar nova demanda' sends 'new demanda'", async () => {
    mocks.decidirRevisao.mockResolvedValue({
      tipo: "sucesso",
      mensagem: "Nova demanda 77 criada a partir da ocorrência.",
      demandaId: 77,
    });
    const { user } = montar({ candidatas: [] });

    await user.click(screen.getByRole("button", { name: "Criar nova demanda" }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/revisao/6"));
    expect(dadosEnviados()).toEqual({ decisao: "NOVA_DEMANDA", ocorrenciaId: "5", rodada: "3" });
    expect((await avisoAsync("Nova demanda 77 criada a partir da ocorrência.")).textContent).toContain(
      "Nova demanda 77 criada a partir da ocorrência.",
    );
    expect(screen.getByRole("link", { name: "Ver demanda 77" })).toBeTruthy();
  });
});

describe("PainelDeRevisao: reprocess", () => {
  const MSG_REPROCESSADA = "Ocorrência enviada para nova comparação automática.";
  const DICA =
    "Envia a ocorrência de volta à comparação automática. Ela sai desta fila e pode voltar com outras candidatas.";
  const reprocessar = () => screen.getByRole("button", { name: /Reprocessar/ });

  it.each([
    ["with candidates", [candidata(12)]],
    ["without candidates", []],
  ])("%s it is offered, described by its hint", (_nome, candidatas) => {
    montar({ candidatas });

    const idDica = reprocessar().getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(idDica)?.textContent).toBe(DICA);
  });

  it("every decision form carries the occurrence and the round", () => {
    montar();

    for (const botao of [associar(), diferentes(), reprocessar()]) {
      const dados = new FormData(botao.closest("form") as HTMLFormElement);
      expect(dados.get("ocorrenciaId")).toBe("5");
      expect(dados.get("rodada")).toBe("3");
    }
  });

  it("sends the decision without a candidate, shows the notice without a link and moves on", async () => {
    mocks.decidirRevisao.mockResolvedValue({ tipo: "sucesso", mensagem: MSG_REPROCESSADA });
    const { user } = montar();

    await user.click(reprocessar());

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/revisao/6"));
    expect(dadosEnviados()).toEqual({ decisao: "REPROCESSAR", ocorrenciaId: "5", rodada: "3" });
    const resumo = await avisoAsync(MSG_REPROCESSADA);
    expect(resumo.textContent).toBe(MSG_REPROCESSADA);
    expect(within(resumo).queryByRole("link")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("while sending it is busy, the others are disabled and nothing else is sent", async () => {
    let concluir: (estado: EstadoRevisao) => void = () => undefined;
    mocks.decidirRevisao.mockReturnValue(
      new Promise<EstadoRevisao>((resolve) => {
        concluir = resolve;
      }),
    );
    const { user } = montar();

    await user.click(reprocessar());
    await waitFor(() => expect(reprocessar().getAttribute("aria-busy")).toBe("true"));
    expect(associar().getAttribute("aria-disabled")).toBe("true");
    expect(diferentes().getAttribute("aria-disabled")).toBe("true");
    await user.click(reprocessar());
    await user.click(associar());
    await user.click(diferentes());

    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);

    concluir({ tipo: "sucesso", mensagem: MSG_REPROCESSADA });
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(reprocessar().getAttribute("aria-disabled")).toBe("true"));
  });
});

describe("PainelDeRevisao: new data for the same occurrence", () => {
  const painel = (props: Partial<PainelDeRevisaoProps>) => (
    <AvisosRevisao>
      <PainelDeRevisao
        ocorrenciaId={5}
        rodada={3}
        candidatas={[candidata(12), candidata(13)]}
        proximoHref="/revisao/6"
        {...props}
      />
    </AvisosRevisao>
  );

  async function noSegundoCandidato() {
    const user = userEvent.setup();
    const resultado = render(painel({}));
    await user.click(screen.getByRole("button", { name: "Próxima candidata" }));
    expect(screen.getByText("Candidata 2 de 2")).toBeTruthy();
    return { user, ...resultado };
  }

  it("the same round and candidates keep the selection, even with newer data", async () => {
    const { rerender } = await noSegundoCandidato();

    rerender(painel({ candidatas: [candidata(12), candidata(13, { scoreFinal: 0.1 })] }));

    expect(screen.getByText("Candidata 2 de 2")).toBeTruthy();
    expect(screen.getByRole("article", { name: "Candidata: demanda 13" })).toBeTruthy();
  });

  it.each<[string, Partial<PainelDeRevisaoProps>, string]>([
    ["a new round", { rodada: 4 }, "Candidata 1 de 2"],
    ["a replaced candidate", { candidatas: [candidata(12), candidata(14)] }, "Candidata 1 de 2"],
    [
      "an added candidate",
      { candidatas: [candidata(12), candidata(13), candidata(14)] },
      "Candidata 1 de 3",
    ],
  ])("%s goes back to the first candidate", async (_nome, props, posicao) => {
    const { rerender, user } = await noSegundoCandidato();

    rerender(painel(props));

    expect(screen.getByText(posicao)).toBeTruthy();
    expect(screen.getByRole("article", { name: "Candidata: demanda 12" })).toBeTruthy();
    // What is sent is what is shown.
    await user.click(associar());
    await waitFor(() => expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1));
    expect(dadosEnviados().demandaId).toBe("12");
  });

  it("a removed candidate does not leave the selection behind", async () => {
    const { rerender } = await noSegundoCandidato();

    rerender(painel({ candidatas: [candidata(12)] }));
    rerender(painel({}));

    expect(screen.getByText("Candidata 1 de 2")).toBeTruthy();
  });

  it("a 'reload' summary survives the refresh, focused, and the next try sends the new round", async () => {
    const MENSAGEM =
      "As candidatas desta ocorrência mudaram. Confira de novo antes de decidir.";
    mocks.decidirRevisao.mockResolvedValueOnce({
      tipo: "erro",
      causa: "recarregar",
      mensagem: MENSAGEM,
      campos: {},
    });
    const user = userEvent.setup();
    const { rerender } = render(painel({}));

    await user.click(associar());
    const resumo = await screen.findByRole("group", { name: MENSAGEM });
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(mocks.replace).not.toHaveBeenCalled();

    rerender(painel({ rodada: 4, candidatas: [candidata(14)] }));

    expect(screen.getByRole("group", { name: MENSAGEM })).toBe(resumo);
    expect(screen.getAllByText(MENSAGEM)).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();

    await user.click(associar());
    await waitFor(() => expect(mocks.decidirRevisao).toHaveBeenCalledTimes(2));
    expect(dadosEnviados(1)).toMatchObject({ rodada: "4", demandaId: "14" });
  });

  it("a 'reload' summary stays when the user chooses another candidate", async () => {
    mocks.decidirRevisao.mockResolvedValue({
      tipo: "erro",
      causa: "recarregar",
      mensagem: "Lista atualizada.",
      campos: {},
    });
    const user = userEvent.setup();
    render(painel({}));

    await user.click(associar());
    await screen.findByRole("group", { name: "Lista atualizada." });
    await user.click(screen.getByRole("button", { name: "Próxima candidata" }));

    expect(screen.getByRole("group", { name: "Lista atualizada." })).toBeTruthy();
  });

  it("a closed candidate's field error survives the refresh", async () => {
    const MENSAGEM = "Esta demanda foi encerrada. Escolha outra candidata.";
    mocks.decidirRevisao.mockResolvedValue(
      erro("campo", "Revise o campo indicado.", { demandaId: MENSAGEM }),
    );
    const user = userEvent.setup();
    const { rerender } = render(painel({}));

    await user.click(associar());
    await screen.findByText(MENSAGEM);
    rerender(painel({ candidatas: [candidata(12), candidata(13, { scoreFinal: 0.1 })] }));

    expect(screen.getByText(MENSAGEM)).toBeTruthy();
    expect(screen.getByRole("group", { name: "Revise o campo indicado." })).toBeTruthy();
  });

  const MSG_ENCERRADA = "Esta demanda foi encerrada. Escolha outra candidata.";
  const ERRO_ENCERRADA = erro("campo", "Revise o campo indicado.", { demandaId: MSG_ENCERRADA });

  function semErroDeCampo() {
    expect(screen.queryByText(MSG_ENCERRADA)).toBeNull();
    expect(screen.queryByRole("group", { name: "Revise o campo indicado." })).toBeNull();
    expect(associar().getAttribute("aria-describedby")).toBeNull();
  }

  it.each<[string, Partial<PainelDeRevisaoProps>]>([
    ["the submitted candidate leaves the list", { candidatas: [candidata(12), candidata(14)] }],
    ["a new round moves the selection", { rodada: 4 }],
    [
      "an added candidate moves the selection",
      { candidatas: [candidata(12), candidata(13), candidata(14)] },
    ],
  ])("a field error does not move to another candidate when %s", async (_nome, props) => {
    mocks.decidirRevisao.mockResolvedValue(ERRO_ENCERRADA);
    const { rerender, user } = await noSegundoCandidato();

    await user.click(associar());
    await screen.findByText(MSG_ENCERRADA);
    rerender(painel(props));

    expect(screen.getByRole("article", { name: "Candidata: demanda 12" })).toBeTruthy();
    semErroDeCampo();

    // Dismissed for good: it does not come back with the old offer.
    rerender(painel({}));
    semErroDeCampo();
  });

  it("a field error that arrives together with a new offer is not shown on another candidate", async () => {
    let concluir: (estado: EstadoRevisao) => void = () => undefined;
    mocks.decidirRevisao.mockReturnValue(
      new Promise<EstadoRevisao>((resolve) => {
        concluir = resolve;
      }),
    );
    const { rerender, user } = await noSegundoCandidato();

    await user.click(associar());
    await waitFor(() => expect(associar().getAttribute("aria-busy")).toBe("true"));
    rerender(painel({ candidatas: [candidata(12), candidata(14)] }));
    await act(async () => {
      concluir(ERRO_ENCERRADA);
    });

    await waitFor(() => expect(associar().getAttribute("aria-busy")).not.toBe("true"));
    semErroDeCampo();
  });

  it("a field error stays when a new offer still shows the submitted candidate", async () => {
    mocks.decidirRevisao.mockResolvedValue(ERRO_ENCERRADA);
    const user = userEvent.setup();
    const { rerender } = render(painel({}));

    await user.click(associar());
    await screen.findByText(MSG_ENCERRADA);
    rerender(painel({ candidatas: [candidata(12), candidata(14)] }));

    expect(screen.getByText(MSG_ENCERRADA)).toBeTruthy();
    expect(screen.getByRole("group", { name: "Revise o campo indicado." })).toBeTruthy();
  });

  it("conflict then new offer unlocks the buttons; the same offer stays blocked", async () => {
    mocks.decidirRevisao.mockResolvedValueOnce(CONFLITO);
    const user = userEvent.setup();
    const { rerender } = render(painel({ proximoHref: "/revisao" }));
    await user.click(associar());
    await waitFor(() => expect(associar().getAttribute("aria-disabled")).toBe("true"));

    rerender(painel({ proximoHref: "/revisao" }));
    expect(associar().getAttribute("aria-disabled")).toBe("true");
    await user.click(associar());
    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);

    // Same round, another set of candidates.
    rerender(painel({ proximoHref: "/revisao", candidatas: [candidata(14)] }));

    expect(associar().getAttribute("aria-disabled")).toBeNull();
    expect(diferentes().getAttribute("aria-disabled")).toBeNull();
    await user.click(associar());
    await waitFor(() => expect(mocks.decidirRevisao).toHaveBeenCalledTimes(2));
    expect(dadosEnviados(1)).toMatchObject({ rodada: "3", demandaId: "14" });
  });

  it("a notice for a move to the same path goes away on the next item", async () => {
    mocks.pathname.atual = "/revisao";
    const user = userEvent.setup();
    const { rerender } = render(painel({ proximoHref: "/revisao" }));
    await user.click(associar());
    await screen.findByRole("group", { name: MSG_SUCESSO });

    mocks.pathname.atual = "/revisao/9";
    rerender(painel({ proximoHref: "/revisao" }));

    expect(screen.queryByRole("group", { name: MSG_SUCESSO })).toBeNull();
  });

  it("an occurrence that comes back in a new round can be decided again", async () => {
    const user = userEvent.setup();
    const { rerender } = render(painel({ proximoHref: "/revisao" }));
    await user.click(screen.getByRole("button", { name: /Reprocessar/ }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Reprocessar/ }).getAttribute("aria-disabled")).toBe(
        "true",
      ),
    );

    rerender(painel({ proximoHref: "/revisao", rodada: 4 }));

    expect(associar().getAttribute("aria-disabled")).toBeNull();
    await user.click(associar());
    await waitFor(() => expect(mocks.decidirRevisao).toHaveBeenCalledTimes(2));
    expect(dadosEnviados(1).rodada).toBe("4");
  });
});

describe("PainelDeRevisao: conflict (someone else decided)", () => {
  it("shows the notice (no demanda link) and moves on", async () => {
    mocks.decidirRevisao.mockResolvedValue(CONFLITO);
    const { user } = montar();

    await user.click(associar());

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/revisao/6"));
    const resumo = await avisoAsync(MSG_CONFLITO);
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

describe("PainelDeRevisao: unknown outcome (WD7)", () => {
  const MENSAGEM = `Sobre a decisão anterior: ${MENSAGEM_RESULTADO_INCERTO}`;
  const INCERTO: EstadoRevisao = {
    tipo: "erro",
    causa: "recarregar",
    mensagem: MENSAGEM_RESULTADO_INCERTO,
    campos: {},
    incerto: true,
  };

  /** Keyed by occurrence, as the review screen renders it. */
  const painel = (ocorrenciaId: number) => (
    <AvisosRevisao>
      <PainelDeRevisao
        key={ocorrenciaId}
        ocorrenciaId={ocorrenciaId}
        rodada={3}
        candidatas={[candidata(12)]}
        proximoHref="/revisao/6"
      />
    </AvisosRevisao>
  );

  it("shows one alert notice, focused, without moving on, blocking or an inline summary", async () => {
    mocks.decidirRevisao.mockResolvedValue(INCERTO);
    const user = userEvent.setup();
    render(painel(5));

    await user.click(associar());

    const resumo = await screen.findByRole("group", { name: MENSAGEM });
    await waitFor(() => expect(document.activeElement).toBe(resumo));
    expect(resumo.textContent).toBe(MENSAGEM);
    expect(resumo.className).toContain("text-erro-ink");
    expect(screen.getAllByText(MENSAGEM)).toHaveLength(1);
    expect(screen.queryByText(MENSAGEM_RESULTADO_INCERTO)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(mocks.replace).not.toHaveBeenCalled();
    for (const botao of [associar(), diferentes()]) {
      expect(botao.getAttribute("aria-disabled")).toBeNull();
    }
    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);
  });

  it("the same text without the flag is an ordinary failure: an inline summary, no notice", async () => {
    // The screen keys on `incerto`, never on the message text.
    const semFlag: EstadoRevisao = {
      tipo: "erro",
      causa: "recarregar",
      mensagem: MENSAGEM_RESULTADO_INCERTO,
      campos: {},
    };
    mocks.decidirRevisao.mockResolvedValue(semFlag);
    const user = userEvent.setup();
    render(painel(5));

    await user.click(associar());

    const resumo = await screen.findByRole("group", { name: MENSAGEM_RESULTADO_INCERTO });
    expect(resumo.textContent).toBe(MENSAGEM_RESULTADO_INCERTO);
    expect(screen.queryByText(MENSAGEM)).toBeNull();
    expect(screen.getAllByText(MENSAGEM_RESULTADO_INCERTO)).toHaveLength(1);
  });

  it("outlives the item at the same path and is dropped on another path", async () => {
    mocks.pathname.atual = "/revisao";
    mocks.decidirRevisao.mockResolvedValue(INCERTO);
    const user = userEvent.setup();
    const { rerender } = render(painel(5));
    await user.click(associar());
    const resumo = await screen.findByRole("group", { name: MENSAGEM });

    rerender(painel(6));

    expect(screen.getByRole("group", { name: MENSAGEM })).toBe(resumo);
    expect(document.activeElement).toBe(resumo);
    expect(screen.queryByText(MENSAGEM_RESULTADO_INCERTO)).toBeNull();

    mocks.pathname.atual = "/revisao/7";
    rerender(painel(7));
    expect(screen.queryByRole("group", { name: MENSAGEM })).toBeNull();

    // Dropped for good: going back does not bring it again.
    mocks.pathname.atual = "/revisao";
    rerender(painel(5));
    expect(screen.queryByRole("group", { name: MENSAGEM })).toBeNull();
  });

  it("an answer that arrives on another item is shown there and does not follow further", async () => {
    let concluir: (estado: EstadoRevisao) => void = () => undefined;
    mocks.decidirRevisao.mockReturnValue(
      new Promise<EstadoRevisao>((resolve) => {
        concluir = resolve;
      }),
    );
    const user = userEvent.setup();
    const { rerender } = render(painel(5));
    await user.click(associar());
    await waitFor(() => expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1));

    mocks.pathname.atual = "/revisao/6";
    rerender(painel(6));
    await act(async () => {
      concluir(INCERTO);
    });

    const resumo = await screen.findByRole("group", { name: MENSAGEM });
    await waitFor(() => expect(document.activeElement).toBe(resumo));

    mocks.pathname.atual = "/revisao/7";
    rerender(painel(7));
    expect(screen.queryByRole("group", { name: MENSAGEM })).toBeNull();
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

describe("PainelDeRevisao: layout order and hidden headings", () => {
  const barra = () => screen.getByRole("button", { name: "Reprocessar" }).closest(".sticky") as HTMLElement;

  it("without candidates the error summary sits in the grid row above the decision bar", async () => {
    mocks.decidirRevisao.mockResolvedValue(erro("geral", "Erro no servidor. Tente novamente."));
    const { user } = montar({ candidatas: [] });

    await user.click(screen.getByRole("button", { name: "Criar nova demanda" }));

    const resumo = await screen.findByRole("group", { name: "Erro no servidor. Tente novamente." });
    expect(resumo.parentElement?.className).toContain("lg:row-start-2");
    expect(barra().className).toContain("lg:row-start-3");
  });

  it("with a candidate the error summary stays on row 10 and the bar on row 11", async () => {
    mocks.decidirRevisao.mockResolvedValue(erro("geral", "Erro no servidor. Tente novamente."));
    const { user } = montar();

    await user.click(associar());

    const resumo = await screen.findByRole("group", { name: "Erro no servidor. Tente novamente." });
    expect(resumo.parentElement?.className).toContain("lg:row-start-9");
    expect(barra().className).toContain("lg:row-start-10");
  });

  it("a field error and the summary share one row container, so neither hides the other", async () => {
    mocks.decidirRevisao.mockResolvedValue(
      erro("campo", "Revise o campo indicado.", { demandaId: "Escolha uma das candidatas da lista." }),
    );
    const { user } = montar();

    await user.click(associar());

    const resumo = await screen.findByRole("group", { name: "Revise o campo indicado." });
    const texto = screen.getByText("Escolha uma das candidatas da lista.");
    expect(texto.parentElement).toBe(resumo.parentElement);
    expect(resumo.parentElement?.className).toContain("lg:row-start-9");
    expect(texto.className).not.toContain("row-start");
    expect(resumo.className).not.toContain("row-start");
  });

  it("keeps the signals heading and subtitle for screen readers only (C14)", () => {
    montar();

    const secao = screen.getByRole("region", { name: "Por que o sistema ficou em dúvida" });
    expect(secao.getAttribute("aria-describedby")).toBeTruthy();
    const titulo = screen.getByRole("heading", { level: 2, name: "Por que o sistema ficou em dúvida" });
    expect(titulo.className).toContain("sr-only");
    expect(screen.getByText("Semelhança entre a ocorrência e a demanda, por sinal").className).toContain("sr-only");
  });
});
