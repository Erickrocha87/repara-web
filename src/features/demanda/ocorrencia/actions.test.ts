// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok, type PainelFailure, type Resultado } from "@/server/api/falhas";
import type { DemandaDetalhe, Ocorrencia, PaginaOcorrencias } from "@/server/painel/dominio";
import type { SessaoPainel } from "@/server/session/dal";

import { corrigirCategoriaOcorrencia, separarOcorrencia } from "./actions";
import {
  ESTADO_OCORRENCIA_INICIAL,
  MSG_BUSCA_INCOMPLETA,
  MSG_CATEGORIA_ATUAL,
  MSG_CATEGORIA_INVALIDA,
  MSG_CONFLITO,
  MSG_ENCERRADA,
  MSG_NAO_ENCONTRADA,
  MSG_OCORRENCIA_AUSENTE,
  MSG_REVISE,
  MSG_UNICA,
} from "./estado";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(`redirect:${destino}`);
  }
}

const mocks = vi.hoisted(() => ({
  executarComSessao: vi.fn(),
  demanda: vi.fn(),
  ocorrencias: vi.fn(),
  categorias: vi.fn(),
  separar: vi.fn(),
  corrigirCategoria: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (destino: string): never => {
    throw new Redirecionou(destino);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/server/session/dal", () => ({ executarComSessao: mocks.executarComSessao }));

const BURACO = { id: 1, codigo: "BURACO", nome: "Buraco" };
const ESGOTO = { id: 2, codigo: "ESGOTO", nome: "Esgoto" };

const ATUAL: DemandaDetalhe = {
  id: 42,
  categoria: BURACO,
  status: "ABERTA",
  relatos: 2,
  criadoEm: "2026-11-12T15:00:00Z",
  raioAgrupamentoMetros: 40,
  historico: [],
  transicoesPermitidas: ["EM_ANDAMENTO"],
  versao: "v1",
  totalOcorrencias: 2,
};

function ocorrencia(id: number): Ocorrencia {
  return {
    id,
    criadoEm: "2026-11-01T15:05:00Z",
    descricao: `Relato ${id}`,
    distanciaMetros: 5,
    identificada: false,
    origem: "AUTOMATICA",
    imagens: [],
  };
}

const PAGINA: PaginaOcorrencias = { itens: [ocorrencia(13), ocorrencia(12)], total: 2 };

beforeEach(() => {
  mocks.demanda.mockReset().mockResolvedValue(ok(ATUAL));
  mocks.ocorrencias.mockReset().mockResolvedValue(ok(PAGINA));
  mocks.categorias.mockReset().mockResolvedValue(ok([BURACO, ESGOTO]));
  mocks.separar.mockReset().mockResolvedValue(ok({ demandaNovaId: 77 }));
  mocks.corrigirCategoria.mockReset().mockResolvedValue(ok(undefined));
  mocks.revalidatePath.mockReset();
  mocks.executarComSessao.mockReset().mockImplementation(
    (fn: (sessao: SessaoPainel) => Promise<Resultado<unknown>>) =>
      fn({
        gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" },
        modo: "demo",
        repositorio: {
          demanda: mocks.demanda,
          ocorrencias: mocks.ocorrencias,
          categorias: mocks.categorias,
          separar: mocks.separar,
          corrigirCategoria: mocks.corrigirCategoria,
        },
      } as unknown as SessaoPainel),
  );
});

function formulario(campos: Record<string, string>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

const BASE = { demandaId: "42", ocorrenciaId: "13", versao: "v1" };
const PEDIDO_CATEGORIA = { ...BASE, categoriaId: "2" };

const separar = (campos: Record<string, string> = BASE) =>
  separarOcorrencia(ESTADO_OCORRENCIA_INICIAL, formulario(campos));
const corrigir = (campos: Record<string, string> = PEDIDO_CATEGORIA) =>
  corrigirCategoriaOcorrencia(ESTADO_OCORRENCIA_INICIAL, formulario(campos));

const GERAL_INVALIDO = {
  tipo: "erro",
  causa: "geral",
  mensagem: "Algum dado não foi aceito. Revise e tente novamente.",
  campos: {},
} as const;

describe("separarOcorrencia: success", () => {
  it("separates the occurrence and returns the new demanda for the notice link", async () => {
    const estado = await separar();

    expect(mocks.separar).toHaveBeenCalledTimes(1);
    expect(mocks.separar).toHaveBeenCalledWith(13);
    expect(estado).toEqual({
      tipo: "sucesso",
      mensagem: "Ocorrência separada na nova demanda 77.",
      demandaNovaId: 77,
    });
  });

  it("re-reads the demanda and checks the occurrence is in it before the call", async () => {
    await separar();

    expect(mocks.demanda).toHaveBeenCalledWith(42);
    expect(mocks.ocorrencias).toHaveBeenCalledWith(42, { pagina: 1, tamanho: 50 });
  });

  it("revalidates the old and the new demanda, the queue and the layout (menu counters)", async () => {
    await separar();

    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/77");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("ignores forged extra fields (status, category, author)", async () => {
    await separar({ ...BASE, categoriaId: "9", status: "RESOLVIDA", gestorNome: "Outro" });

    expect(mocks.separar).toHaveBeenCalledWith(13);
  });

  it("finds an occurrence that is on a later page of the demanda", async () => {
    mocks.ocorrencias.mockImplementation((_id: number, pag: { pagina: number }) =>
      Promise.resolve(
        ok({ itens: pag.pagina === 1 ? [ocorrencia(1)] : [ocorrencia(13)], total: 51 }),
      ),
    );

    await separar();

    expect(mocks.ocorrencias).toHaveBeenCalledTimes(2);
    expect(mocks.separar).toHaveBeenCalledWith(13);
  });
});

describe("separarOcorrencia: session", () => {
  it("answers naoAutenticado with a redirect and calls nothing", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    const erro = await separar().catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(Redirecionou);
    expect(erro).toHaveProperty("destino", "/entrar?expirou=1");
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.separar).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("checks the session before reading the input (even a forged form needs it)", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(separar({ demandaId: "lixo" })).rejects.toBeInstanceOf(Redirecionou);

    expect(mocks.executarComSessao).toHaveBeenCalledTimes(1);
  });

  it("a backend 401 during the split also goes to /entrar", async () => {
    mocks.separar.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(separar()).rejects.toHaveProperty("destino", "/entrar?expirou=1");
  });

  it("a session without permission is shown as the permission text and nothing is called", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "acessoNegado" }));

    expect(await separar()).toMatchObject({
      tipo: "erro",
      causa: "geral",
      mensagem: "Você não tem permissão para esta ação.",
    });
    expect(mocks.separar).not.toHaveBeenCalled();
  });
});

describe("separarOcorrencia: input", () => {
  it.each(["", "0", "-3", "1.5", "abc", "1e3"])("a forged occurrence id (%j) is refused and calls nothing", async (id) => {
    expect(await separar({ ...BASE, ocorrenciaId: id })).toEqual(GERAL_INVALIDO);

    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.separar).not.toHaveBeenCalled();
  });

  it.each(["", "0", "abc"])("a forged demanda id (%j) is refused and calls nothing", async (id) => {
    expect(await separar({ ...BASE, demandaId: id })).toEqual(GERAL_INVALIDO);

    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.separar).not.toHaveBeenCalled();
  });

  it("a missing version token is refused and calls nothing", async () => {
    const sem: Record<string, string> = { ...BASE };
    delete sem.versao;

    expect(await separar(sem)).toEqual(GERAL_INVALIDO);
    expect(mocks.separar).not.toHaveBeenCalled();
  });
});

describe("separarOcorrencia: repository rules", () => {
  it("refuses to split the last occurrence of the demanda (A12) and refreshes the page", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, totalOcorrencias: 1 }));

    const estado = await separar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_UNICA, campos: {} });
    expect(mocks.separar).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("a closed demanda says 'Demanda encerrada.' and refreshes the page", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, status: "RESOLVIDA", transicoesPermitidas: [] }));

    const estado = await separar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_ENCERRADA, campos: {} });
    expect(mocks.separar).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("closed by `encerradoEm` alone also counts as closed", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, encerradoEm: "2026-11-20T10:00:00Z" }));

    expect(await separar()).toMatchObject({ mensagem: MSG_ENCERRADA });
    expect(mocks.separar).not.toHaveBeenCalled();
  });

  it("an occurrence of ANOTHER demanda (forged id) is refused and nothing is split", async () => {
    const estado = await separar({ ...BASE, ocorrenciaId: "999" });

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_OCORRENCIA_AUSENTE, campos: {} });
    expect(mocks.separar).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("stops looking after the last page when the occurrence is not found", async () => {
    mocks.ocorrencias.mockResolvedValue(ok({ itens: [ocorrencia(1)], total: 1 }));

    await separar({ ...BASE, ocorrenciaId: "999" });

    expect(mocks.ocorrencias).toHaveBeenCalledTimes(1);
  });

  it("stops looking on an empty page (a repository that lies about the total)", async () => {
    mocks.ocorrencias.mockResolvedValue(ok({ itens: [], total: 5000 }));

    expect(await separar()).toMatchObject({ mensagem: MSG_OCORRENCIA_AUSENTE });
    expect(mocks.ocorrencias).toHaveBeenCalledTimes(1);
  });

  it("a demanda that no longer exists is 'not found' and refreshes the page", async () => {
    mocks.demanda.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    const estado = await separar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_NAO_ENCONTRADA, campos: {} });
    expect(mocks.separar).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("a failure while listing the occurrences becomes app text and nothing is split", async () => {
    mocks.ocorrencias.mockResolvedValue(falhou({ tipo: "servidor" }));

    expect(await separar()).toMatchObject({ causa: "geral", mensagem: "Erro no servidor. Tente novamente." });
    expect(mocks.separar).not.toHaveBeenCalled();
  });
});

/** A repository whose page size is capped below the requested one (the real backend may do it). */
function repositorioComTeto(todas: readonly number[], teto: number): void {
  mocks.ocorrencias.mockImplementation((_id: number, pag: { pagina: number; tamanho: number }) => {
    const tamanho = Math.min(pag.tamanho, teto);
    const inicio = (pag.pagina - 1) * tamanho;
    return Promise.resolve(
      ok({ itens: todas.slice(inicio, inicio + tamanho).map(ocorrencia), total: todas.length }),
    );
  });
}

describe("ownership scan (M1)", () => {
  const ids = Array.from({ length: 95 }, (_v, i) => i + 1);

  it("finds an occurrence when the backend caps the page size below the requested one", async () => {
    repositorioComTeto(ids, 20);

    expect(await separar({ ...BASE, ocorrenciaId: "95" })).toMatchObject({ tipo: "sucesso" });
    expect(mocks.separar).toHaveBeenCalledWith(95);
  });

  it("a forged id is 'not in this demanda' after reading everything the backend announced", async () => {
    repositorioComTeto(ids, 20);

    expect(await separar({ ...BASE, ocorrenciaId: "999" })).toMatchObject({
      mensagem: MSG_OCORRENCIA_AUSENTE,
    });
    expect(mocks.ocorrencias).toHaveBeenCalledTimes(5);
    expect(mocks.separar).not.toHaveBeenCalled();
  });

  it("stops on an empty page even when the announced total is far larger", async () => {
    mocks.ocorrencias.mockResolvedValue(ok({ itens: [], total: 5000 }));

    expect(await corrigir()).toMatchObject({ mensagem: MSG_OCORRENCIA_AUSENTE });
    expect(mocks.ocorrencias).toHaveBeenCalledTimes(1);
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
  });

  it("reaching the page cap is an explicit 'incomplete search', not 'not in this demanda'", async () => {
    mocks.ocorrencias.mockImplementation((_id: number, pag: { pagina: number }) =>
      Promise.resolve(
        ok({
          itens: Array.from({ length: 50 }, (_v, i) => ocorrencia(10_000 + pag.pagina * 100 + i)),
          total: 100_000,
        }),
      ),
    );

    const estado = await separar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_BUSCA_INCOMPLETA, campos: {} });
    expect(mocks.ocorrencias).toHaveBeenCalledTimes(40);
    expect(mocks.separar).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("the incomplete search also blocks a category change", async () => {
    mocks.ocorrencias.mockImplementation((_id: number, pag: { pagina: number }) =>
      Promise.resolve(ok({ itens: [ocorrencia(20_000 + pag.pagina)], total: 100_000 })),
    );

    expect(await corrigir()).toMatchObject({ mensagem: MSG_BUSCA_INCOMPLETA });
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
  });

  it("cheap checks run before the scan: a bad category never lists occurrences", async () => {
    await corrigir({ ...BASE, categoriaId: "99" });
    await corrigir({ ...BASE, categoriaId: "1" });

    expect(mocks.ocorrencias).not.toHaveBeenCalled();
  });

  it("a single-occurrence demanda is refused before the scan on a split", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, totalOcorrencias: 1 }));

    await separar();

    expect(mocks.ocorrencias).not.toHaveBeenCalled();
  });

  it("version conflict and closed still come first, ahead of the category checks", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, versao: "v9" }));
    expect(await corrigir({ ...BASE, categoriaId: "99" })).toMatchObject({ causa: "conflito" });

    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, status: "RESOLVIDA", transicoesPermitidas: [] }));
    expect(await corrigir({ ...BASE, categoriaId: "99" })).toMatchObject({ mensagem: MSG_ENCERRADA });
  });
});

describe("separarOcorrencia: conflict", () => {
  it("a different version is a conflict before any split, and the page data is refreshed", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, versao: "v9" }));

    const estado = await separar();

    expect(estado).toEqual({ tipo: "erro", causa: "conflito", mensagem: MSG_CONFLITO, campos: {} });
    expect(mocks.separar).not.toHaveBeenCalled();
    expect(mocks.ocorrencias).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("the conflict is checked before 'closed' and 'single occurrence': stale data never reads as another error", async () => {
    mocks.demanda.mockResolvedValue(
      ok({ ...ATUAL, versao: "v9", status: "RESOLVIDA", totalOcorrencias: 1, transicoesPermitidas: [] }),
    );

    expect(await separar()).toMatchObject({ causa: "conflito" });
  });

  it("a 409 from the backend on the split is the same conflict, with a refresh", async () => {
    mocks.separar.mockResolvedValue(falhou({ tipo: "conflito" }));

    const estado = await separar();

    expect(estado).toEqual({ tipo: "erro", causa: "conflito", mensagem: MSG_CONFLITO, campos: {} });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });
});

describe("separarOcorrencia: failures become app-owned text", () => {
  const casos: ReadonlyArray<[string, PainelFailure, string]> = [
    ["limiteExcedido", { tipo: "limiteExcedido", segundos: 30 }, "Muitas tentativas. Aguarde 30 s."],
    ["servicoIndisponivel", { tipo: "servicoIndisponivel" }, "Serviço indisponível. Tente em instantes."],
    ["servidor", { tipo: "servidor" }, "Erro no servidor. Tente novamente."],
    ["semConexao", { tipo: "semConexao" }, "Sem conexão com o servidor. Tente novamente."],
    ["tempoEsgotado", { tipo: "tempoEsgotado" }, "O servidor demorou para responder. Tente novamente."],
    ["respostaInvalida", { tipo: "respostaInvalida" }, "O servidor enviou uma resposta inesperada. Tente novamente."],
    ["desconhecida", { tipo: "desconhecida", status: 418 }, "Não foi possível concluir a ação. Tente novamente."],
    ["acessoNegado", { tipo: "acessoNegado" }, "Você não tem permissão para esta ação."],
    ["requisicaoInvalida", { tipo: "requisicaoInvalida", campos: ["ocorrenciaId", "segredo"] }, "Algum dado não foi aceito. Revise e tente novamente."],
  ];

  it.each(casos)("%s from the split", async (_nome, falha, mensagem) => {
    mocks.separar.mockResolvedValue(falhou(falha));

    const estado = await separar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem, campos: {} });
    // Only "conflict" and "gone" refresh the page; no other failure changes the data.
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("naoEncontrado from the split is 'the occurrence is not here any more' and refreshes", async () => {
    mocks.separar.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    expect(await separar()).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: MSG_OCORRENCIA_AUSENTE,
      campos: {},
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("does not swallow an exception of the repository", async () => {
    mocks.separar.mockRejectedValue(new Error("boom"));

    await expect(separar()).rejects.toThrow("boom");
  });
});

describe("corrigirCategoriaOcorrencia: success", () => {
  it("moves the occurrence to the chosen category and says so", async () => {
    const estado = await corrigir();

    expect(mocks.corrigirCategoria).toHaveBeenCalledTimes(1);
    expect(mocks.corrigirCategoria).toHaveBeenCalledWith(13, 2);
    expect(estado).toEqual({
      tipo: "sucesso",
      mensagem: "Categoria corrigida para Esgoto. A ocorrência saiu desta demanda e foi agrupada de novo.",
    });
  });

  it("revalidates this demanda, every detail (the receiving one is unknown), the queue and the layout", async () => {
    await corrigir();

    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/[id]", "page");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("ignores forged extra fields", async () => {
    await corrigir({ ...PEDIDO_CATEGORIA, status: "RESOLVIDA", gestorNome: "Outro" });

    expect(mocks.corrigirCategoria).toHaveBeenCalledWith(13, 2);
  });
});

describe("corrigirCategoriaOcorrencia: session and input", () => {
  it("answers naoAutenticado with a redirect and calls nothing", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(corrigir()).rejects.toHaveProperty("destino", "/entrar?expirou=1");
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each(["", "0", "-1", "1.5", "abc", "1e3"])("a forged category id (%j) is a field error and calls nothing", async (id) => {
    const estado = await corrigir({ ...BASE, categoriaId: id });

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { categoriaId: MSG_CATEGORIA_INVALIDA },
    });
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
  });

  it("a forged occurrence id is refused and calls nothing", async () => {
    expect(await corrigir({ ...PEDIDO_CATEGORIA, ocorrenciaId: "abc" })).toEqual(GERAL_INVALIDO);
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
  });
});

describe("corrigirCategoriaOcorrencia: repository rules", () => {
  it("a category that the repository does not list is a field error (the browser's list is not trusted)", async () => {
    const estado = await corrigir({ ...BASE, categoriaId: "99" });

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { categoriaId: MSG_CATEGORIA_INVALIDA },
    });
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
  });

  it("the current category is a field error with its own text", async () => {
    const estado = await corrigir({ ...BASE, categoriaId: "1" });

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { categoriaId: MSG_CATEGORIA_ATUAL },
    });
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
  });

  it("a closed demanda says 'Demanda encerrada.' and refreshes the page", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, status: "REJEITADA", transicoesPermitidas: [] }));

    expect(await corrigir()).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_ENCERRADA, campos: {} });
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("an occurrence of ANOTHER demanda (forged id) is refused", async () => {
    expect(await corrigir({ ...PEDIDO_CATEGORIA, ocorrenciaId: "999" })).toMatchObject({
      mensagem: MSG_OCORRENCIA_AUSENTE,
    });
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
  });

  it("the last occurrence of a demanda CAN change category (only the split needs two)", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, totalOcorrencias: 1 }));
    mocks.ocorrencias.mockResolvedValue(ok({ itens: [ocorrencia(13)], total: 1 }));

    expect(await corrigir()).toMatchObject({ tipo: "sucesso" });
    expect(mocks.corrigirCategoria).toHaveBeenCalledWith(13, 2);
  });

  it("a failure while listing the categories becomes app text and nothing changes", async () => {
    mocks.categorias.mockResolvedValue(falhou({ tipo: "semConexao" }));

    expect(await corrigir()).toMatchObject({ causa: "geral", mensagem: "Sem conexão com o servidor. Tente novamente." });
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
  });

  it("a demanda that no longer exists is 'not found' and refreshes the page", async () => {
    mocks.demanda.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    expect(await corrigir()).toMatchObject({ mensagem: MSG_NAO_ENCONTRADA });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });
});

describe("corrigirCategoriaOcorrencia: conflict and backend failures", () => {
  it("a different version is a conflict before anything else, and the page is refreshed", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, versao: "v9" }));

    expect(await corrigir()).toEqual({ tipo: "erro", causa: "conflito", mensagem: MSG_CONFLITO, campos: {} });
    expect(mocks.categorias).not.toHaveBeenCalled();
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("a 409 from the backend is the same conflict", async () => {
    mocks.corrigirCategoria.mockResolvedValue(falhou({ tipo: "conflito" }));

    expect(await corrigir()).toMatchObject({ causa: "conflito", mensagem: MSG_CONFLITO });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("a backend field error on the category shows app text, never the server's", async () => {
    mocks.corrigirCategoria.mockResolvedValue(
      falhou({ tipo: "requisicaoInvalida", campos: ["categoriaId", "campoSecretoDoServidor"] }),
    );

    const estado = await corrigir();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { categoriaId: MSG_CATEGORIA_INVALIDA },
    });
    expect(JSON.stringify(estado)).not.toContain("campoSecreto");
  });

  it("a backend validation error on a field the form does not own is the generic text", async () => {
    mocks.corrigirCategoria.mockResolvedValue(falhou({ tipo: "requisicaoInvalida", campos: ["versao"] }));

    expect(await corrigir()).toEqual(GERAL_INVALIDO);
  });

  it("a backend 401 goes to /entrar", async () => {
    mocks.corrigirCategoria.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(corrigir()).rejects.toHaveProperty("destino", "/entrar?expirou=1");
  });

  it("a server failure is app text and refreshes nothing", async () => {
    mocks.corrigirCategoria.mockResolvedValue(falhou({ tipo: "servidor" }));

    expect(await corrigir()).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: "Erro no servidor. Tente novamente.",
      campos: {},
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does not swallow an exception of the repository", async () => {
    mocks.corrigirCategoria.mockRejectedValue(new Error("boom"));

    await expect(corrigir()).rejects.toThrow("boom");
  });
});
