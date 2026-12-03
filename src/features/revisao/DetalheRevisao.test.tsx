import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, MENSAGEM_RESULTADO_INCERTO, ok } from "@/server/api/falhas";
import type { CandidataRevisao, ItemRevisao } from "@/server/painel/dominio";

import { AvisosRevisao } from "./AvisosRevisao";
import { DetalheRevisao } from "./DetalheRevisao";
import { PainelDeRevisao } from "./PainelDeRevisao";

const mocks = vi.hoisted(() => ({
  sessaoOuTela: vi.fn(),
  revisoes: vi.fn(),
  revisao: vi.fn(),
  notFound: vi.fn(),
  replace: vi.fn(),
  decidirRevisao: vi.fn(),
  pathname: { atual: "/revisao" },
}));

vi.mock("@/features/shell/sessao-ou-tela", () => ({ sessaoOuTela: mocks.sessaoOuTela }));
vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  useRouter: () => ({ replace: mocks.replace }),
  usePathname: () => mocks.pathname.atual,
}));
vi.mock("./actions", () => ({ decidirRevisao: mocks.decidirRevisao }));

const BURACO = { id: 1, codigo: "BURACO", nome: "Buraco" };

function candidata(id: number, scoreFinal: number): CandidataRevisao {
  return {
    demanda: {
      id,
      categoria: BURACO,
      status: "ABERTA",
      relatos: 2,
      criadoEm: "2026-11-01T10:00:00Z",
    },
    scoreFinal,
    distanciaMetros: 20,
    raioMetros: 40,
    imagens: [],
  };
}

function item(id: number, candidatas: readonly CandidataRevisao[] = []): ItemRevisao {
  return {
    ocorrencia: {
      id,
      criadoEm: "2026-11-20T10:00:00Z",
      descricao: `Relato ${id}`,
      identificada: false,
      imagens: [],
      codigoRastreio: "7K2MQ9XT",
      categoria: BURACO,
    },
    rodada: 2,
    candidatas,
  };
}

/** Serves both reads from the same items: the list (summaries) and each detail. */
function emRevisao(itens: readonly ItemRevisao[], total: number = itens.length) {
  mocks.revisoes.mockResolvedValue(
    ok({
      itens: itens.map((i) => ({
        ocorrenciaId: i.ocorrencia.id,
        categoria: i.ocorrencia.categoria,
        criadoEm: i.ocorrencia.criadoEm,
        candidatas: i.candidatas.length,
      })),
      total,
    }),
  );
  mocks.revisao.mockImplementation(async (id: number) => {
    const achado = itens.find((i) => i.ocorrencia.id === id);
    return achado === undefined ? falhou({ tipo: "naoEncontrado" }) : ok(achado);
  });
}

function sessao() {
  return {
    ok: true,
    sessao: {
      gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" },
      modo: "demo",
      repositorio: { revisoes: mocks.revisoes, revisao: mocks.revisao },
    },
  };
}

async function renderizar(ocorrenciaId?: string) {
  render(
    await DetalheRevisao(
      ocorrenciaId === undefined ? {} : { params: Promise.resolve({ ocorrenciaId }) },
    ),
  );
}

beforeEach(() => {
  mocks.sessaoOuTela.mockReset().mockResolvedValue(sessao());
  mocks.revisoes.mockReset();
  mocks.revisao.mockReset();
  emRevisao([item(5, [candidata(12, 0.5), candidata(13, 0.9)]), item(6), item(7)]);
  mocks.notFound.mockReset().mockImplementation(() => {
    throw new Error("NEXT_NOT_FOUND");
  });
  mocks.replace.mockReset();
  mocks.decidirRevisao
    .mockReset()
    .mockResolvedValue({ tipo: "sucesso", mensagem: "Nova demanda 77 criada a partir da ocorrência.", demandaId: 77 });
});

describe("DetalheRevisao: session", () => {
  it("checks the session first and asks the repository of that session", async () => {
    await renderizar();

    expect(mocks.sessaoOuTela).toHaveBeenCalledTimes(1);
    expect(mocks.revisoes).toHaveBeenCalledTimes(1);
  });

  it("renders the failure screen and calls no repository when the session check fails", async () => {
    mocks.sessaoOuTela.mockResolvedValue({ ok: false, tela: <p role="alert">falha de sessao</p> });

    await renderizar();

    expect(screen.getByRole("alert").textContent).toBe("falha de sessao");
    expect(mocks.revisoes).not.toHaveBeenCalled();
    expect(mocks.revisao).not.toHaveBeenCalled();
  });

  it("does not swallow a redirect thrown by the DAL", async () => {
    mocks.sessaoOuTela.mockRejectedValue(new Error("NEXT_REDIRECT"));

    await expect(DetalheRevisao({})).rejects.toThrow("NEXT_REDIRECT");
  });

  it("checks the session before the id (a bad id with no session reveals nothing)", async () => {
    mocks.sessaoOuTela.mockResolvedValue({ ok: false, tela: <p>falha</p> });

    await renderizar("abc");

    expect(mocks.notFound).not.toHaveBeenCalled();
  });

  it("lets an exception of the repository reach the error boundary", async () => {
    mocks.revisoes.mockRejectedValue(new Error("boom"));

    await expect(DetalheRevisao({})).rejects.toThrow("boom");
  });

  it("lets an exception of the detail read reach the error boundary", async () => {
    mocks.revisao.mockRejectedValue(new Error("boom detalhe"));

    await expect(DetalheRevisao({})).rejects.toThrow("boom detalhe");
  });
});

describe("DetalheRevisao: reads", () => {
  it("reads the window of the 100 oldest once, then the detail of the first item once", async () => {
    await renderizar();

    expect(mocks.revisoes.mock.calls).toEqual([[{ pagina: 1, tamanho: 100 }]]);
    expect(mocks.revisao.mock.calls).toEqual([[5]]);
  });

  it("with an id reads that detail once, without waiting for the list", async () => {
    mocks.revisoes.mockReturnValue(new Promise(() => undefined));

    void DetalheRevisao({ params: Promise.resolve({ ocorrenciaId: "6" }) });

    await waitFor(() => expect(mocks.revisao.mock.calls).toEqual([[6]]));
    expect(mocks.revisoes).toHaveBeenCalledTimes(1);
  });

  it("renders the occurrence and the candidates from the detail", async () => {
    const detalhe = item(6, [candidata(21, 0.4)]);
    mocks.revisao.mockResolvedValue(
      ok({ ...detalhe, ocorrencia: { ...detalhe.ocorrencia, descricao: "Texto do detalhe" } }),
    );

    await renderizar("6");

    expect(screen.getByText("Texto do detalhe")).toBeTruthy();
    expect(screen.getByRole("article", { name: "Candidata: demanda 21" })).toBeTruthy();
  });

  it("sends the detail's round with the decision", async () => {
    const user = userEvent.setup();
    await renderizar("6");

    await user.click(screen.getByRole("button", { name: "Criar nova demanda" }));

    await waitFor(() => expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1));
    const dados = mocks.decidirRevisao.mock.calls[0][1] as FormData;
    expect(dados.get("rodada")).toBe("2");
    expect(dados.get("ocorrenciaId")).toBe("6");
  });
});

describe("DetalheRevisao: window of the queue", () => {
  it("N is the total of the queue, not the size of the window", async () => {
    emRevisao([item(5), item(6)], 250);

    await renderizar("6");

    expect(screen.getByText("Ocorrência 2 de 250")).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "Fila de revisão" });
    expect(within(nav).getByRole("link", { name: "Anterior" }).getAttribute("href")).toBe("/revisao/5");
    expect(within(nav).getByText("Próxima").getAttribute("aria-disabled")).toBe("true");
  });

  it("an item outside the window has no position, no links and goes to the queue root after", async () => {
    const user = userEvent.setup();
    emRevisao([item(5), item(6)], 250);
    mocks.revisao.mockResolvedValue(ok(item(500)));

    await renderizar("500");

    expect(screen.getByText("250 em revisão")).toBeTruthy();
    expect(screen.queryByText(/Ocorrência \d+ de/)).toBeNull();
    expect(screen.getByText("Relato 500")).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "Fila de revisão" });
    expect(within(nav).getByText("Anterior").getAttribute("aria-disabled")).toBe("true");
    expect(within(nav).getByText("Próxima").getAttribute("aria-disabled")).toBe("true");
    expect(within(nav).queryByRole("link")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Criar nova demanda" }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/revisao"));
  });

  it("the first item gone between the two reads says it is no longer in review", async () => {
    mocks.revisao.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    await renderizar();

    expect(screen.getByText("Esta ocorrência não está mais em revisão.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /É o mesmo problema|Criar nova demanda/ })).toBeNull();
  });

  it("an empty window with an id shows the empty state", async () => {
    mocks.revisoes.mockResolvedValue(ok({ itens: [], total: 0 }));
    mocks.revisao.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    await renderizar("5");

    expect(screen.getByText("Nenhuma ocorrência em revisão.")).toBeTruthy();
  });
});

describe("DetalheRevisao: queue position", () => {
  it("without an id opens the first (oldest) item, 'Ocorrência 1 de N', with only a next link", async () => {
    await renderizar();

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Revisão de agrupamento");
    expect(screen.getByText("Ocorrência 1 de 3")).toBeTruthy();
    expect(screen.getByText("Relato 5")).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "Fila de revisão" });
    expect(within(nav).getByText("Anterior").getAttribute("aria-disabled")).toBe("true");
    expect(within(nav).getByRole("link", { name: "Próxima" }).getAttribute("href")).toBe("/revisao/6");
  });

  it("a given id opens that item with both links", async () => {
    await renderizar("6");

    expect(screen.getByText("Ocorrência 2 de 3")).toBeTruthy();
    expect(screen.getByText("Relato 6")).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "Fila de revisão" });
    expect(within(nav).getByRole("link", { name: "Anterior" }).getAttribute("href")).toBe("/revisao/5");
    expect(within(nav).getByRole("link", { name: "Próxima" }).getAttribute("href")).toBe("/revisao/7");
  });

  it("the last item has no next link", async () => {
    await renderizar("7");

    const nav = screen.getByRole("navigation", { name: "Fila de revisão" });
    expect(within(nav).getByText("Próxima").getAttribute("aria-disabled")).toBe("true");
  });

  it("sorts the queue oldest first even when the repository does not (ties by id)", async () => {
    const em = (id: number, criadoEm: string): ItemRevisao => {
      const base = item(id);
      return { ...base, ocorrencia: { ...base.ocorrencia, criadoEm } };
    };
    emRevisao([
      em(9, "2026-11-22T10:00:00Z"),
      em(8, "2026-11-20T10:00:00Z"),
      em(7, "2026-11-20T10:00:00Z"),
    ]);

    await renderizar();

    // Oldest first: 7 and 8 tie (by id), 9 is the newest.
    expect(screen.getByText("Ocorrência 1 de 3")).toBeTruthy();
    expect(screen.getByText("Relato 7")).toBeTruthy();
    const nav = screen.getByRole("navigation", { name: "Fila de revisão" });
    expect(within(nav).getByRole("link", { name: "Próxima" }).getAttribute("href")).toBe("/revisao/8");
  });

  it("after deciding, the screen moves to the next item", async () => {
    const user = userEvent.setup();
    await renderizar("6");

    await user.click(screen.getByRole("button", { name: "Criar nova demanda" }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/revisao/7"));
  });

  it("after deciding the LAST item, the screen moves to the previous (nearest remaining), not the first", async () => {
    const user = userEvent.setup();
    await renderizar("7");

    await user.click(screen.getByRole("button", { name: "Criar nova demanda" }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/revisao/6"));
  });

  it("after deciding the only item, the screen goes to the queue root (the empty state)", async () => {
    const user = userEvent.setup();
    emRevisao([item(5)]);
    await renderizar();

    await user.click(screen.getByRole("button", { name: "Criar nova demanda" }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith("/revisao"));
  });

  it.each(["abc", "0", "-1", "1.5", "007", "1e3"])("an invalid id (%j) is not-found", async (id) => {
    await expect(DetalheRevisao({ params: Promise.resolve({ ocorrenciaId: id }) })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );

    expect(mocks.revisoes).not.toHaveBeenCalled();
    expect(mocks.revisao).not.toHaveBeenCalled();
  });

  it("an id that is not in the queue (decided meanwhile) says so and links back to the queue", async () => {
    await renderizar("999");

    expect(screen.getByText("Esta ocorrência não está mais em revisão.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Voltar à fila de revisão" }).getAttribute("href")).toBe("/revisao");
    expect(screen.queryByRole("button", { name: /É o mesmo problema|Criar nova demanda/ })).toBeNull();
  });
});

describe("DetalheRevisao: states", () => {
  it("an empty queue shows the empty state with a link to the demanda queue", async () => {
    emRevisao([]);

    await renderizar();

    expect(mocks.revisao).not.toHaveBeenCalled();
    expect(screen.getByText("Nenhuma ocorrência em revisão.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ir para a fila de demandas" }).getAttribute("href")).toBe("/demandas");
  });

  it("a failure shows app-owned text and no server text, with a retry", async () => {
    mocks.revisoes.mockResolvedValue(falhou({ tipo: "servidor" }));

    await renderizar();

    const alerta = screen.getByRole("alert");
    expect(alerta.textContent).toContain("Não foi possível carregar a revisão.");
    expect(alerta.textContent).toContain("Erro no servidor. Tente novamente.");
    expect(screen.getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
  });

  it.each([undefined, "5"])("a failure of the detail read shows app-owned text (id %s)", async (id) => {
    mocks.revisao.mockResolvedValue(falhou({ tipo: "servidor" }));

    await renderizar(id);

    const alerta = screen.getByRole("alert");
    expect(alerta.textContent).toContain("Não foi possível carregar a revisão.");
    expect(alerta.textContent).toContain("Erro no servidor. Tente novamente.");
  });

  it("a backend 401 on the detail also shows 'Entrar novamente'", async () => {
    mocks.revisao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await renderizar();

    expect(screen.getByRole("link", { name: "Entrar novamente" })).toBeTruthy();
  });

  it("a backend 401 shows 'Entrar novamente' as a plain link", async () => {
    mocks.revisoes.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await renderizar();

    expect(screen.getByRole("link", { name: "Entrar novamente" })).toBeTruthy();
  });
});

describe("DetalheRevisao: candidates", () => {
  it("sorts the candidates by combined score, highest first", async () => {
    await renderizar();

    // Candidate 13 (0.9) comes before 12 (0.5).
    expect(screen.getByRole("article", { name: "Candidata: demanda 13" })).toBeTruthy();
    expect(screen.getByText("Candidata 1 de 2")).toBeTruthy();
  });

  it("zero candidates shows the 'could not compare' text and only 'Criar nova demanda'", async () => {
    await renderizar("6");

    expect(screen.getByText("O sistema não conseguiu comparar esta ocorrência.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Criar nova demanda" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /É o mesmo problema/ })).toBeNull();
  });

  it("hands the client panel and the links neither the tracking code nor the citizen text", async () => {
    const arvore = await DetalheRevisao({ params: Promise.resolve({ ocorrenciaId: "5" }) });
    const elementos: ReactElement<Record<string, unknown>>[] = [];
    const percorrer = (no: ReactNode): void => {
      if (Array.isArray(no)) return no.forEach(percorrer);
      if (!isValidElement<Record<string, unknown>>(no)) return;
      elementos.push(no);
      percorrer(no.props.children as ReactNode);
    };
    percorrer(arvore);

    const painel = elementos.filter((e) => e.type === PainelDeRevisao);
    expect(painel).toHaveLength(1);
    const enviado = JSON.stringify([painel[0].key, painel[0].props]);
    const enderecos = JSON.stringify(elementos.map((e) => [e.key, e.props.href]));
    for (const texto of [enviado, enderecos]) {
      expect(texto).not.toContain("7K2MQ9XT");
      expect(texto).not.toContain("Relato 5");
    }
  });

  it("shows the new occurrence with the display code and no citizen identity", async () => {
    await renderizar();

    const coluna = screen.getByRole("region", { name: "Nova ocorrência" });
    expect(coluna.textContent).toContain("RPR-7K2M-Q9XT");
    expect(coluna.textContent).toContain("Relato anônimo");
  });
});

describe("DetalheRevisao: unknown outcome of a decision (WD7)", () => {
  const MENSAGEM = `Sobre a decisão anterior: ${MENSAGEM_RESULTADO_INCERTO}`;

  /** The screen inside the layout of "/revisao", which keeps the notices. */
  async function tela(ocorrenciaId: string | undefined) {
    const conteudo = await DetalheRevisao(
      ocorrenciaId === undefined ? {} : { params: Promise.resolve({ ocorrenciaId }) },
    );
    return <AvisosRevisao>{conteudo}</AvisosRevisao>;
  }

  it.each<[string, string | undefined, readonly ItemRevisao[], string]>([
    ["the next occurrence at the queue root", undefined, [item(6), item(7)], "Relato 6"],
    [
      "the 'no longer in review' state",
      "5",
      [item(6)],
      "Esta ocorrência não está mais em revisão.",
    ],
    ["the empty queue", undefined, [], "Nenhuma ocorrência em revisão."],
  ])(
    "the notice stays, focused, over %s and goes away on another path",
    async (_nome, id, depois, texto) => {
      mocks.pathname.atual = id === undefined ? "/revisao" : `/revisao/${id}`;
      mocks.decidirRevisao.mockResolvedValue({
        tipo: "erro",
        causa: "recarregar",
        mensagem: MENSAGEM_RESULTADO_INCERTO,
        campos: {},
        incerto: true,
      });
      const user = userEvent.setup();
      const { rerender } = render(await tela(id));

      await user.click(screen.getByRole("button", { name: /É o mesmo problema/ }));
      const aviso = await screen.findByRole("group", { name: MENSAGEM });
      await waitFor(() => expect(document.activeElement).toBe(aviso));

      // The refresh asked for by the action: the change had been applied.
      emRevisao(depois);
      rerender(await tela(id));

      expect(screen.getByText(texto)).toBeTruthy();
      expect(screen.getByRole("group", { name: MENSAGEM })).toBe(aviso);
      expect(document.activeElement).toBe(aviso);
      expect(screen.getAllByText(MENSAGEM)).toHaveLength(1);
      expect(screen.queryByText(MENSAGEM_RESULTADO_INCERTO)).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(mocks.replace).not.toHaveBeenCalled();

      mocks.pathname.atual = "/revisao/7";
      rerender(await tela(id));

      expect(screen.queryByRole("group", { name: MENSAGEM })).toBeNull();
    },
  );
});
