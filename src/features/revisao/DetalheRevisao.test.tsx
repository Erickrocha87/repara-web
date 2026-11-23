import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok } from "@/server/api/falhas";
import type { CandidataRevisao, ItemRevisao } from "@/server/painel/dominio";

import { DetalheRevisao } from "./DetalheRevisao";

const mocks = vi.hoisted(() => ({
  sessaoOuTela: vi.fn(),
  revisoes: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock("@/features/shell/sessao-ou-tela", () => ({ sessaoOuTela: mocks.sessaoOuTela }));
vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("./actions", () => ({ decidirRevisao: vi.fn() }));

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
      distanciaMetros: 0,
      identificada: false,
      origem: "AUTOMATICA",
      imagens: [],
      codigoRastreio: "7K2MQ9XT",
      categoria: BURACO,
    },
    candidatas,
  };
}

function sessao() {
  return {
    ok: true,
    sessao: {
      gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" },
      modo: "demo",
      repositorio: { revisoes: mocks.revisoes },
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
  mocks.revisoes
    .mockReset()
    .mockResolvedValue(ok([item(5, [candidata(12, 0.5), candidata(13, 0.9)]), item(6), item(7)]));
  mocks.notFound.mockReset().mockImplementation(() => {
    throw new Error("NEXT_NOT_FOUND");
  });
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

  it.each(["abc", "0", "-1", "1.5", "007", "1e3"])("an invalid id (%j) is not-found", async (id) => {
    await expect(DetalheRevisao({ params: Promise.resolve({ ocorrenciaId: id }) })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );

    expect(mocks.revisoes).not.toHaveBeenCalled();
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
    mocks.revisoes.mockResolvedValue(ok([]));

    await renderizar();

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

  it("shows the new occurrence with the display code and no citizen identity", async () => {
    await renderizar();

    const coluna = screen.getByRole("region", { name: "Nova ocorrência" });
    expect(coluna.textContent).toContain("RPR-7K2M-Q9XT");
    expect(coluna.textContent).toContain("Relato anônimo");
  });
});
