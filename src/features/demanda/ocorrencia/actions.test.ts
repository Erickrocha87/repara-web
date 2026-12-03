// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  falhou,
  MENSAGEM_RESULTADO_INCERTO,
  ok,
  type PainelFailure,
  type Resultado,
} from "@/server/api/falhas";
import type { DemandaDetalhe } from "@/server/painel/dominio";
import type { SessaoPainel } from "@/server/session/dal";

import { corrigirCategoriaOcorrencia, separarOcorrencia } from "./actions";
import {
  ESTADO_OCORRENCIA_INICIAL,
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
  unioes: [],
  transicoesPermitidas: ["EM_ANDAMENTO"],
  versao: "v1",
  totalOcorrencias: 2,
};

beforeEach(() => {
  mocks.demanda.mockReset().mockResolvedValue(ok(ATUAL));
  // Present only so the tests can prove the actions never list occurrences.
  mocks.ocorrencias.mockReset();
  mocks.categorias.mockReset().mockResolvedValue(ok([BURACO, ESGOTO]));
  mocks.separar.mockReset().mockResolvedValue(ok({ demandaNovaId: 77 }));
  mocks.corrigirCategoria.mockReset().mockResolvedValue(ok({ reavaliacao: true }));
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

/** What the port receives. */
const PEDIDO_SEPARAR = { ocorrenciaId: 13, demandaId: 42, versao: "v1" };
const PEDIDO_PORTA_CATEGORIA = { ...PEDIDO_SEPARAR, categoriaId: 2 };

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
    expect(mocks.separar).toHaveBeenCalledWith(PEDIDO_SEPARAR);
    expect(estado).toEqual({
      tipo: "sucesso",
      mensagem: "Ocorrência separada na nova demanda 77.",
      demandaNovaId: 77,
    });
  });

  it("re-reads the demanda before the call and never lists its occurrences", async () => {
    await separar();

    expect(mocks.demanda).toHaveBeenCalledWith(42);
    expect(mocks.ocorrencias).not.toHaveBeenCalled();
  });

  it("sends the form's demanda and version; the backend decides whether the occurrence is there", async () => {
    await separar({ ...BASE, ocorrenciaId: "999" });

    expect(mocks.separar).toHaveBeenCalledWith({ ...PEDIDO_SEPARAR, ocorrenciaId: 999 });
    expect(mocks.ocorrencias).not.toHaveBeenCalled();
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

    expect(mocks.separar).toHaveBeenCalledWith(PEDIDO_SEPARAR);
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

  it("a demanda that no longer exists is 'not found' and refreshes the page", async () => {
    mocks.demanda.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    const estado = await separar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_NAO_ENCONTRADA, campos: {} });
    expect(mocks.separar).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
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

  it.each([
    ["demandaEncerrada", MSG_ENCERRADA],
    ["ocorrenciaUnica", MSG_UNICA],
  ] as const)("a 409 %s from the split has its own text and refreshes", async (causa, mensagem) => {
    mocks.separar.mockResolvedValue(falhou({ tipo: "conflito", causa }));

    expect(await separar()).toEqual({ tipo: "erro", causa: "geral", mensagem, campos: {} });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });
});

describe("separarOcorrencia: failures become app-owned text", () => {
  const casos: ReadonlyArray<[string, PainelFailure, string]> = [
    ["limiteExcedido", { tipo: "limiteExcedido", segundos: 30 }, "Muitas tentativas. Aguarde 30 s."],
    ["servicoIndisponivel", { tipo: "servicoIndisponivel" }, "Serviço indisponível. Tente em instantes."],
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
    expect(mocks.corrigirCategoria).toHaveBeenCalledWith(PEDIDO_PORTA_CATEGORIA);
    expect(mocks.ocorrencias).not.toHaveBeenCalled();
    expect(estado).toEqual({
      tipo: "sucesso",
      mensagem:
        "Categoria corrigida para Esgoto. A ocorrência saiu desta demanda e passa de novo pelo agrupamento automático.",
    });
  });

  it.each([
    [
      "the whole demanda moved, although the screen showed two occurrences",
      2,
      { reavaliacao: false, demandaId: 42 },
      "Categoria corrigida para Esgoto. A demanda inteira passou para essa categoria.",
    ],
    [
      "the occurrence left, although the screen showed a single one",
      1,
      { reavaliacao: true },
      "Categoria corrigida para Esgoto. A ocorrência saiu desta demanda e passa de novo pelo agrupamento automático.",
    ],
  ] as const)("the message follows the port's answer: %s", async (_nome, total, resposta, mensagem) => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, totalOcorrencias: total }));
    mocks.corrigirCategoria.mockResolvedValue(ok(resposta));

    expect(await corrigir()).toEqual({ tipo: "sucesso", mensagem });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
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

    expect(mocks.corrigirCategoria).toHaveBeenCalledWith(PEDIDO_PORTA_CATEGORIA);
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
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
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
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("a closed demanda says 'Demanda encerrada.' and refreshes the page", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, status: "REJEITADA", transicoesPermitidas: [] }));

    expect(await corrigir()).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_ENCERRADA, campos: {} });
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("the last occurrence of a demanda CAN change category (only the split needs two)", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, totalOcorrencias: 1 }));

    expect(await corrigir()).toMatchObject({ tipo: "sucesso" });
    expect(mocks.corrigirCategoria).toHaveBeenCalledWith(PEDIDO_PORTA_CATEGORIA);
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

  it("version conflict and closed still come first, ahead of the category checks", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, versao: "v9" }));
    expect(await corrigir({ ...BASE, categoriaId: "99" })).toMatchObject({ causa: "conflito" });

    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, status: "RESOLVIDA", transicoesPermitidas: [] }));
    expect(await corrigir({ ...BASE, categoriaId: "99" })).toMatchObject({ mensagem: MSG_ENCERRADA });
  });

  it("a 409 from the backend is the same conflict", async () => {
    mocks.corrigirCategoria.mockResolvedValue(falhou({ tipo: "conflito" }));

    expect(await corrigir()).toMatchObject({ causa: "conflito", mensagem: MSG_CONFLITO });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("a 409 demandaEncerrada from the change says 'Demanda encerrada.' and refreshes", async () => {
    mocks.corrigirCategoria.mockResolvedValue(
      falhou({ tipo: "conflito", causa: "demandaEncerrada" }),
    );

    expect(await corrigir()).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_ENCERRADA, campos: {} });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("naoEncontrado from the change is 'the occurrence is not here any more' and refreshes", async () => {
    mocks.corrigirCategoria.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    expect(await corrigir()).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: MSG_OCORRENCIA_AUSENTE,
      campos: {},
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("naoEncontrado from the category list is not about the occurrence and refreshes nothing", async () => {
    mocks.categorias.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    expect(await corrigir()).toMatchObject({
      causa: "geral",
      mensagem: "Não encontramos o que você procurou.",
    });
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each([
    [{ tipo: "servicoIndisponivel" }, "Serviço indisponível. Tente em instantes."],
    [{ tipo: "limiteExcedido", segundos: 30 }, "Muitas tentativas. Aguarde 30 s."],
  ] as const)("%j from the change is app text and refreshes nothing", async (falha, mensagem) => {
    mocks.corrigirCategoria.mockResolvedValue(falhou(falha));

    expect(await corrigir()).toEqual({ tipo: "erro", causa: "geral", mensagem, campos: {} });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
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
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("a backend validation error on a field the form does not own is the generic text", async () => {
    mocks.corrigirCategoria.mockResolvedValue(falhou({ tipo: "requisicaoInvalida", campos: ["versao"] }));

    expect(await corrigir()).toEqual(GERAL_INVALIDO);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("a backend 401 goes to /entrar", async () => {
    mocks.corrigirCategoria.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(corrigir()).rejects.toHaveProperty("destino", "/entrar?expirou=1");
  });

  it("does not swallow an exception of the repository", async () => {
    mocks.corrigirCategoria.mockRejectedValue(new Error("boom"));

    await expect(corrigir()).rejects.toThrow("boom");
  });
});

describe("unknown outcome (WD7)", () => {
  const INCERTAS: ReadonlyArray<[string, PainelFailure, string]> = [
    ["tempoEsgotado", { tipo: "tempoEsgotado" }, "O servidor demorou para responder. Tente novamente."],
    ["semConexao", { tipo: "semConexao" }, "Sem conexão com o servidor. Tente novamente."],
    ["respostaInvalida", { tipo: "respostaInvalida" }, "O servidor enviou uma resposta inesperada. Tente novamente."],
    ["servidor", { tipo: "servidor" }, "Erro no servidor. Tente novamente."],
    ["desconhecida", { tipo: "desconhecida", status: 418 }, "Não foi possível concluir a ação. Tente novamente."],
  ];
  const AVISO = {
    tipo: "erro",
    causa: "geral",
    mensagem: MENSAGEM_RESULTADO_INCERTO,
    campos: {},
    // The typed flag the screen keys on (never the text).
    incerto: true,
  };

  it.each(INCERTAS)("%s after the split was sent: refreshes, asks to check, never resends", async (_n, falha) => {
    mocks.separar.mockResolvedValue(falhou(falha));

    expect(await separar()).toEqual(AVISO);
    expect(mocks.revalidatePath.mock.calls).toEqual([["/demandas/42"], ["/demandas"], ["/", "layout"]]);
    expect(mocks.separar).toHaveBeenCalledTimes(1);
  });

  it.each(INCERTAS)("%s after the category change was sent: also refreshes every detail", async (_n, falha) => {
    mocks.corrigirCategoria.mockResolvedValue(falhou(falha));

    expect(await corrigir()).toEqual(AVISO);
    expect(mocks.revalidatePath.mock.calls).toEqual([
      ["/demandas/42"],
      ["/demandas"],
      ["/", "layout"],
      ["/demandas/[id]", "page"],
    ]);
    expect(mocks.corrigirCategoria).toHaveBeenCalledTimes(1);
  });

  it.each(INCERTAS)("%s on the read before the split: the common text, no refresh", async (_n, falha, mensagem) => {
    mocks.demanda.mockResolvedValue(falhou(falha));

    expect(await separar()).toEqual({ tipo: "erro", causa: "geral", mensagem, campos: {} });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.separar).not.toHaveBeenCalled();
  });

  it.each(INCERTAS)("%s on a read before the category change: the common text, no refresh", async (_n, falha, mensagem) => {
    const esperado = { tipo: "erro", causa: "geral", mensagem, campos: {} };

    mocks.categorias.mockResolvedValue(falhou(falha));
    expect(await corrigir()).toEqual(esperado);

    mocks.demanda.mockResolvedValue(falhou(falha));
    expect(await corrigir()).toEqual(esperado);

    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.corrigirCategoria).not.toHaveBeenCalled();
  });
});
