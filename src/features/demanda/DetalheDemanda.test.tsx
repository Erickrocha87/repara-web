import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok } from "@/server/api/falhas";
import type { DemandaDetalhe, Ocorrencia, PaginaOcorrencias } from "@/server/painel/dominio";

import { DetalheDemanda } from "./DetalheDemanda";
import { buscarCandidatasUniao } from "./unir/actions";

const mocks = vi.hoisted(() => ({
  sessaoOuTela: vi.fn(),
  demanda: vi.fn(),
  ocorrencias: vi.fn(),
  categorias: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("@/features/shell/sessao-ou-tela", () => ({ sessaoOuTela: mocks.sessaoOuTela }));
vi.mock("next/navigation", () => ({ notFound: mocks.notFound, useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/server/session/dal", () => ({
  ehAdministrador: (gestor: { papel: string }) => gestor.papel === "ADMINISTRADOR",
}));
vi.mock("./situacao/actions", () => ({ alterarSituacao: vi.fn() }));
vi.mock("./unir/actions", () => ({
  unirDemandas: vi.fn(),
  buscarCandidatasUniao: vi.fn().mockResolvedValue({ tipo: "ok", candidatas: [] }),
}));
vi.mock("./ocorrencia/actions", () => ({
  separarOcorrencia: vi.fn(),
  corrigirCategoriaOcorrencia: vi.fn(),
}));

const DETALHE: DemandaDetalhe = {
  id: 42,
  categoria: { id: 1, codigo: "BURACO", nome: "Buraco" },
  status: "ABERTA",
  relatos: 2,
  criadoEm: "2026-11-12T15:00:00Z",
  endereco: "Rua A, 10",
  raioAgrupamentoMetros: 40,
  historico: [{ status: "ABERTA", em: "2026-11-12T15:00:00Z" }],
  unioes: [],
  transicoesPermitidas: ["EM_ANDAMENTO"],
  versao: "versao-secreta",
  totalOcorrencias: 2,
};

function ocorrencia(id: number, extra: Partial<Ocorrencia> = {}): Ocorrencia {
  return {
    id,
    criadoEm: "2026-11-01T15:05:00Z",
    descricao: `Relato ${id}`,
    distanciaMetros: 5,
    identificada: false,
    origem: "AUTOMATICA",
    imagens: [{ id: `${id}-1` }],
    ...extra,
  };
}

const PAGINA: PaginaOcorrencias = { itens: [ocorrencia(2), ocorrencia(1)], total: 2 };

function sessao(
  suportaBairro = true,
  papel: "ADMINISTRADOR" | "SERVIDOR_PUBLICO" = "ADMINISTRADOR",
) {
  return {
    ok: true,
    sessao: {
      gestor: { nome: "G", papel },
      modo: "demo",
      repositorio: {
        suportaBairro,
        demanda: mocks.demanda,
        ocorrencias: mocks.ocorrencias,
        categorias: mocks.categorias,
      },
    },
  };
}

async function renderizar(id = "42", busca: Record<string, string | string[] | undefined> = {}) {
  render(
    await DetalheDemanda({ params: Promise.resolve({ id }), searchParams: Promise.resolve(busca) }),
  );
}

beforeEach(() => {
  mocks.sessaoOuTela.mockReset().mockResolvedValue(sessao());
  mocks.demanda.mockReset().mockResolvedValue(ok(DETALHE));
  mocks.ocorrencias.mockReset().mockResolvedValue(ok(PAGINA));
  mocks.categorias.mockReset().mockResolvedValue(
    ok([
      { id: 1, codigo: "BURACO", nome: "Buraco" },
      { id: 2, codigo: "ESGOTO", nome: "Esgoto" },
    ]),
  );
  mocks.notFound.mockReset().mockImplementation(() => {
    throw new Error("NEXT_NOT_FOUND");
  });
});

describe("DetalheDemanda: session", () => {
  it("checks the session first and asks the repository of that session", async () => {
    await renderizar();

    expect(mocks.sessaoOuTela).toHaveBeenCalledTimes(1);
    expect(mocks.demanda).toHaveBeenCalledWith(42);
  });

  it("renders the failure screen and calls no repository when the session check fails", async () => {
    mocks.sessaoOuTela.mockResolvedValue({ ok: false, tela: <p role="alert">falha de sessao</p> });

    await renderizar();

    expect(screen.getByRole("alert").textContent).toBe("falha de sessao");
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.ocorrencias).not.toHaveBeenCalled();
  });

  it("does not swallow a redirect thrown by the DAL", async () => {
    mocks.sessaoOuTela.mockRejectedValue(new Error("NEXT_REDIRECT"));

    await expect(
      DetalheDemanda({ params: Promise.resolve({ id: "42" }), searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("NEXT_REDIRECT");
  });

  it("lets an exception of the repository reach the error boundary", async () => {
    mocks.demanda.mockRejectedValue(new Error("boom"));

    await expect(
      DetalheDemanda({ params: Promise.resolve({ id: "42" }), searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("boom");
  });
});

describe("DetalheDemanda: success", () => {
  it("shows header, occurrences with photos from the proxy, and the side column", async () => {
    await renderizar();

    expect(screen.getByRole("heading", { level: 1, name: "Demanda 42" }).textContent).toBe("Demanda #42");
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.getAllByRole("img", { name: "Foto 1 do relato de 01/11/2026 12:05" })).toHaveLength(2);
    expect(document.querySelectorAll('img[src^="/api/fotos/"]')).toHaveLength(2);
    const lateral = screen.getByRole("complementary", { name: "Resumo da demanda" });
    expect(within(lateral).getByRole("heading", { name: "Ciclo de vida" })).toBeTruthy();
    expect(within(lateral).getByRole("heading", { name: "Histórico de situação" })).toBeTruthy();
    expect(within(lateral).getByText("40 m")).toBeTruthy();
  });

  it("asks for page 1 of 10 by default and for the page the URL says ('pagina=N')", async () => {
    await renderizar();
    expect(mocks.ocorrencias).toHaveBeenLastCalledWith(42, { pagina: 1, tamanho: 10 });

    mocks.ocorrencias.mockResolvedValue(ok({ itens: [ocorrencia(1)], total: 25 }));
    await renderizar("42", { pagina: "3" });
    expect(mocks.ocorrencias).toHaveBeenLastCalledWith(42, { pagina: 3, tamanho: 10 });
    expect(screen.getByRole("link", { name: "Página 3" }).getAttribute("aria-current")).toBe("page");
  });

  it("asks for the size the URL says ('tamanho=25'), and 10 for one not offered", async () => {
    mocks.ocorrencias.mockResolvedValue(ok({ itens: [ocorrencia(1)], total: 60 }));
    await renderizar("42", { tamanho: "25", pagina: "2" });
    expect(mocks.ocorrencias).toHaveBeenLastCalledWith(42, { pagina: 2, tamanho: 25 });

    await renderizar("42", { tamanho: "7" });
    expect(mocks.ocorrencias).toHaveBeenLastCalledWith(42, { pagina: 1, tamanho: 10 });
  });

  it("ignores an invalid 'pagina'", async () => {
    await renderizar("42", { pagina: "abc" });

    expect(mocks.ocorrencias).toHaveBeenLastCalledWith(42, { pagina: 1, tamanho: 10 });
  });

  it("a page past the end shows the last page instead", async () => {
    mocks.ocorrencias
      .mockResolvedValueOnce(ok({ itens: [], total: 22 }))
      .mockResolvedValueOnce(ok({ itens: [ocorrencia(1), ocorrencia(2)], total: 22 }));

    await renderizar("42", { pagina: "9" });

    expect(mocks.ocorrencias).toHaveBeenNthCalledWith(1, 42, { pagina: 9, tamanho: 10 });
    expect(mocks.ocorrencias).toHaveBeenNthCalledWith(2, 42, { pagina: 3, tamanho: 10 });
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "Página 3" }).getAttribute("aria-current")).toBe("page");
  });

  it("never shows the concurrency token, a citizen identity or the tracking code", async () => {
    await renderizar();

    expect(document.body.textContent).not.toContain("versao-secreta");
    expect(document.body.textContent).not.toMatch(/@|RPR-/);
  });

  it("an open demanda offers 'Alterar situação' enabled in the header", async () => {
    await renderizar();

    const botao = screen.getByRole("button", { name: "Alterar situação" }) as HTMLButtonElement;
    expect(botao.getAttribute("aria-disabled")).toBeNull();
    const unir = screen.getByRole("button", { name: "Unir com outra demanda" });
    expect(unir.getAttribute("aria-disabled")).toBeNull();
    expect(screen.queryByText("Demanda encerrada.")).toBeNull();
  });

  it("a closed demanda (AC-20) shows the notice and a disabled 'Alterar situação' that points at it", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...DETALHE, status: "RESOLVIDA", encerradoEm: "2026-11-20T15:00:00Z", transicoesPermitidas: [] }));

    await renderizar();

    const aviso = screen.getByText("Demanda encerrada.");
    const botao = screen.getByRole("button", { name: "Alterar situação" }) as HTMLButtonElement;
    expect(botao.getAttribute("aria-disabled")).toBe("true");
    const semOpcoes = screen.getByText("Nenhuma alteração de situação disponível.");
    expect(botao.getAttribute("aria-describedby")).toBe(`${aviso.id} ${semOpcoes.id}`);
    const unir = screen.getByRole("button", { name: "Unir com outra demanda" });
    expect(unir.getAttribute("aria-disabled")).toBe("true");
    expect(unir.getAttribute("aria-describedby")).toBe(aviso.id);
    // AC-20: the per-occurrence actions are disabled too, pointing at the same notice.
    for (const botao of [
      ...screen.getAllByRole("button", { name: "Separar em nova demanda" }),
      ...screen.getAllByRole("button", { name: "Corrigir categoria" }),
    ]) {
      expect(botao.getAttribute("aria-disabled")).toBe("true");
      expect(botao.getAttribute("aria-describedby")).toBe(aviso.id);
    }
  });

  it("an open demanda with several occurrences offers both actions on every card", async () => {
    await renderizar();

    const separar = screen.getAllByRole("button", { name: "Separar em nova demanda" });
    const corrigir = screen.getAllByRole("button", { name: "Corrigir categoria" });
    expect(separar).toHaveLength(2);
    expect(corrigir).toHaveLength(2);
    for (const botao of [...separar, ...corrigir]) expect(botao.getAttribute("aria-disabled")).toBeNull();
  });

  it.each([
    [true, "Buscar por endereço ou número"],
    [false, "Buscar por protocolo ou número"],
  ])("labels the union search from suportaBairro=%s", async (suportaBairro, rotulo) => {
    mocks.sessaoOuTela.mockResolvedValue(sessao(suportaBairro));
    await renderizar();

    await userEvent.setup().click(screen.getByRole("button", { name: "Unir com outra demanda" }));

    expect(await screen.findByLabelText(rotulo)).toBeTruthy();
  });

  it.each<[string, Partial<DemandaDetalhe>, string]>([
    [
      "the status",
      { status: "ABERTA" },
      "A demanda 7 está em andamento e esta está aberta. Para quem a acompanha não ver a situação voltar, faça a união a partir da demanda 7.",
    ],
    [
      "the protocol",
      { status: "EM_ANDAMENTO", numeroProtocolo: "DEMO-0042" },
      "Não é possível unir estas demandas pelo painel: nos dois sentidos, quem acompanha uma delas perderia o protocolo ou veria a situação voltar.",
    ],
  ])("hands the union guard %s of the current demanda", async (_nome, extra, mensagem) => {
    mocks.demanda.mockResolvedValue(ok({ ...DETALHE, ...extra }));
    vi.mocked(buscarCandidatasUniao).mockResolvedValueOnce({
      tipo: "ok",
      candidatas: [
        {
          id: 7,
          versao: "o7",
          distanciaMetros: 10,
          relatos: 1,
          status: "EM_ANDAMENTO",
          ...(extra.numeroProtocolo === undefined ? {} : { numeroProtocolo: "DEMO-0007" }),
        },
      ],
    });
    await renderizar();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Unir com outra demanda" }));

    await user.click(await screen.findByRole("radio"));

    expect(screen.getByRole("group", { name: mensagem })).toBeTruthy();
  });

  it("a demanda with a single occurrence disables Separar with its own reason, not Corrigir", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...DETALHE, totalOcorrencias: 1 }));
    mocks.ocorrencias.mockResolvedValue(ok({ itens: [ocorrencia(1)], total: 1 }));

    await renderizar();

    const separar = screen.getByRole("button", { name: "Separar em nova demanda" });
    expect(separar.getAttribute("aria-disabled")).toBe("true");
    expect(separar.getAttribute("aria-describedby")).toBe(screen.getByText("Única ocorrência da demanda.").id);
    expect(screen.getByRole("button", { name: "Corrigir categoria" }).getAttribute("aria-disabled")).toBeNull();
  });

  it("when the categories cannot be listed the page still renders and Corrigir says it is unavailable", async () => {
    mocks.categorias.mockResolvedValue(falhou({ tipo: "semConexao" }));

    await renderizar();

    expect(screen.getByRole("heading", { level: 1, name: "Demanda 42" }).textContent).toBe("Demanda #42");
    const corrigir = screen.getAllByRole("button", { name: "Corrigir categoria" })[0];
    expect(corrigir.getAttribute("aria-disabled")).toBe("true");
    expect(screen.getAllByText("Categorias indisponíveis no momento.")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Separar em nova demanda" })[0].getAttribute("aria-disabled")).toBeNull();
  });
});

describe("DetalheDemanda: unioes panel (WD6 AC-9)", () => {
  it("shows the absorbed demandas in the side column to every role", async () => {
    mocks.sessaoOuTela.mockResolvedValue(sessao(true, "SERVIDOR_PUBLICO"));
    mocks.demanda.mockResolvedValue(
      ok({ ...DETALHE, unioes: [{ demandaId: 41, em: "2026-11-21T10:00:00Z", gestorNome: "Maria" }] }),
    );

    await renderizar();

    const lateral = screen.getByRole("complementary", { name: "Resumo da demanda" });
    expect(within(lateral).getByRole("heading", { name: "Demandas unidas a esta" })).toBeTruthy();
    expect(within(lateral).getByText("Demanda 41")).toBeTruthy();
  });

  it("does not render the panel when nothing was absorbed", async () => {
    await renderizar();

    expect(screen.queryByRole("heading", { name: "Demandas unidas a esta" })).toBeNull();
  });
});

describe("DetalheDemanda: union is for administrators only (WD6 AC-5)", () => {
  beforeEach(() => {
    mocks.sessaoOuTela.mockResolvedValue(sessao(true, "SERVIDOR_PUBLICO"));
  });

  it("a SERVIDOR_PUBLICO gets no 'Unir' button, and the rest of the page is unchanged", async () => {
    await renderizar();

    expect(screen.queryByRole("button", { name: "Unir com outra demanda" })).toBeNull();
    const alterar = screen.getByRole("button", { name: "Alterar situação" });
    expect(alterar.getAttribute("aria-disabled")).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Demanda 42" }).textContent).toBe("Demanda #42");
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Separar em nova demanda" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Corrigir categoria" })).toHaveLength(2);
    expect(screen.getByRole("complementary", { name: "Resumo da demanda" })).toBeTruthy();
  });

  it("a closed demanda has no 'Unir' button either, not even a disabled one", async () => {
    mocks.demanda.mockResolvedValue(
      ok({ ...DETALHE, status: "RESOLVIDA", encerradoEm: "2026-11-20T15:00:00Z", transicoesPermitidas: [] }),
    );

    await renderizar();

    expect(screen.getByText("Demanda encerrada.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Unir com outra demanda" })).toBeNull();
    expect(screen.getByRole("button", { name: "Alterar situação" }).getAttribute("aria-disabled")).toBe("true");
  });
});

describe("DetalheDemanda: empty occurrences", () => {
  it("says there is nothing to list and keeps the rest of the page", async () => {
    mocks.ocorrencias.mockResolvedValue(ok({ itens: [], total: 0 }));

    await renderizar();

    expect(screen.getByText("Nenhuma ocorrência para mostrar.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Demanda 42" }).textContent).toBe("Demanda #42");
  });
});

describe("DetalheDemanda: not found", () => {
  it.each(["abc", "0", "-1", "1.5", "01", "1e3", "../1", "9".repeat(20)])(
    "an invalid id (%s) goes to not-found and never reaches the repository",
    async (id) => {
      await expect(renderizar(id)).rejects.toThrow("NEXT_NOT_FOUND");

      expect(mocks.notFound).toHaveBeenCalledTimes(1);
      expect(mocks.demanda).not.toHaveBeenCalled();
    },
  );

  it("still checks the session before looking at an invalid id", async () => {
    mocks.sessaoOuTela.mockResolvedValue({ ok: false, tela: <p role="alert">falha de sessao</p> });

    await renderizar("abc");

    expect(mocks.notFound).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe("falha de sessao");
  });

  it.each(["naoEncontrado", "requisicaoInvalida"] as const)(
    "a %s from the repository goes to not-found",
    async (tipo) => {
      mocks.demanda.mockResolvedValue(
        falhou(tipo === "naoEncontrado" ? { tipo } : { tipo, campos: ["id"] }),
      );

      await expect(renderizar("99999")).rejects.toThrow("NEXT_NOT_FOUND");
      expect(mocks.ocorrencias).not.toHaveBeenCalled();
    },
  );
});

describe("DetalheDemanda: errors", () => {
  it("a backend 401 on the demanda shows the way out and no retry", async () => {
    mocks.demanda.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await renderizar();

    const alerta = screen.getByRole("alert");
    expect(within(alerta).getByRole("link", { name: "Entrar novamente" }).getAttribute("href")).toBe(
      "/sessao/expirada",
    );
    expect(within(alerta).queryByRole("button", { name: "Tentar novamente" })).toBeNull();
    expect(mocks.ocorrencias).not.toHaveBeenCalled();
  });

  it("another failure shows app-owned text with a retry button, never the server's", async () => {
    mocks.demanda.mockResolvedValue(
      falhou({ tipo: "desconhecida", status: 418, message: "SEGREDO do servidor" } as never),
    );

    await renderizar();

    const alerta = screen.getByRole("alert");
    expect(alerta.textContent).toContain("Não foi possível carregar a demanda.");
    expect(alerta.textContent).toContain("Não foi possível concluir a ação.");
    expect(within(alerta).getByRole("button", { name: "Tentar novamente" })).toBeTruthy();
    expect(document.body.textContent).not.toContain("SEGREDO");
  });

  it("a failure only on the occurrences keeps the header and shows the error in their place", async () => {
    mocks.ocorrencias.mockResolvedValue(falhou({ tipo: "semConexao" }));

    await renderizar();

    expect(screen.getByRole("heading", { level: 1, name: "Demanda 42" }).textContent).toBe("Demanda #42");
    const alerta = screen.getByRole("alert");
    expect(alerta.textContent).toContain("Não foi possível carregar as ocorrências.");
    expect(alerta.textContent).toContain("Sem conexão com o servidor. Tente novamente.");
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("a backend 401 on the occurrences also offers to sign in again", async () => {
    mocks.ocorrencias.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await renderizar();

    expect(screen.getByRole("link", { name: "Entrar novamente" }).getAttribute("href")).toBe("/sessao/expirada");
  });
});
