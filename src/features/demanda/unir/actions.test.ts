// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok, type PainelFailure, type Resultado } from "@/server/api/falhas";
import type { CandidataUniao, DemandaDetalhe } from "@/server/painel/dominio";
import type { SessaoPainel } from "@/server/session/dal";

import { buscarCandidatasUniao, unirDemandas } from "./actions";
import {
  ESTADO_UNIAO_INICIAL,
  MSG_BUSCA_INVALIDA,
  MSG_CONFLITO,
  MSG_ENCERRADA,
  MSG_NAO_ENCONTRADA,
  MSG_ORIGEM_ENCERRADA,
  MSG_ORIGEM_INVALIDA,
  MSG_REVISE,
} from "./estado";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(`redirect:${destino}`);
  }
}

const mocks = vi.hoisted(() => ({
  executarComSessao: vi.fn(),
  demanda: vi.fn(),
  unir: vi.fn(),
  candidatasUniao: vi.fn(),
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
const ORIGEM: DemandaDetalhe = { ...ATUAL, id: 7, versao: "o1", relatos: 1, totalOcorrencias: 1 };

/** The repository answers by id: 42 is the current demanda, 7 the candidate. */
function repositorioPorId(atual: Resultado<DemandaDetalhe>, origem: Resultado<DemandaDetalhe>) {
  mocks.demanda.mockImplementation((id: number) => Promise.resolve(id === 42 ? atual : origem));
}

beforeEach(() => {
  mocks.demanda.mockReset();
  repositorioPorId(ok(ATUAL), ok(ORIGEM));
  mocks.unir.mockReset().mockResolvedValue(ok(undefined));
  // By default the repository offers the chosen demanda (7) for the current one.
  mocks.candidatasUniao.mockReset().mockResolvedValue(ok([candidata(7)]));
  mocks.revalidatePath.mockReset();
  mocks.executarComSessao.mockReset().mockImplementation(
    (fn: (sessao: SessaoPainel) => Promise<Resultado<unknown>>) =>
      fn({
        gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" },
        modo: "demo",
        repositorio: {
          demanda: mocks.demanda,
          unir: mocks.unir,
          candidatasUniao: mocks.candidatasUniao,
        },
      } as unknown as SessaoPainel),
  );
});

function formulario(campos: Record<string, string>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

const PEDIDO = { demandaId: "42", origemId: "7", versao: "v1" };

const enviar = (campos: Record<string, string> = PEDIDO) =>
  unirDemandas(ESTADO_UNIAO_INICIAL, formulario(campos));

describe("unirDemandas: success", () => {
  it("merges with the version the user saw and keeps the current demanda as the survivor", async () => {
    const estado = await enviar();

    expect(mocks.unir).toHaveBeenCalledTimes(1);
    expect(mocks.unir).toHaveBeenCalledWith({ demandaId: 42, origemId: 7, versao: "v1" });
    expect(estado).toEqual({
      tipo: "sucesso",
      origemId: 7,
      mensagem: "Demandas unidas: a demanda 7 foi incorporada à demanda 42.",
    });
  });

  it("re-reads BOTH demandas from the repository before the merge", async () => {
    await enviar();

    expect(mocks.demanda).toHaveBeenCalledWith(42);
    expect(mocks.demanda).toHaveBeenCalledWith(7);
  });

  it("revalidates both demandas, the queue and the layout (menu counters)", async () => {
    await enviar();

    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/7");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("ignores forged extra fields (category, author, versions of the other demanda)", async () => {
    await enviar({ ...PEDIDO, categoriaId: "9", gestorNome: "Outro", versaoOrigem: "x", status: "RESOLVIDA" });

    expect(mocks.unir).toHaveBeenCalledWith({ demandaId: 42, origemId: 7, versao: "v1" });
  });
});

describe("unirDemandas: session", () => {
  it("answers naoAutenticado with a redirect and calls nothing", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    const erro = await enviar().catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(Redirecionou);
    expect(erro).toHaveProperty("destino", "/entrar?expirou=1");
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.unir).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("the session is checked before the input is read (even a forged form needs it)", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(enviar({ demandaId: "lixo" })).rejects.toBeInstanceOf(Redirecionou);

    expect(mocks.executarComSessao).toHaveBeenCalledTimes(1);
  });

  it("a backend 401 during the merge also goes to /entrar", async () => {
    mocks.unir.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(enviar()).rejects.toHaveProperty("destino", "/entrar?expirou=1");
  });

  it("a session without permission is shown as the permission text", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "acessoNegado" }));

    const estado = await enviar();

    expect(estado).toMatchObject({ tipo: "erro", causa: "geral", mensagem: "Você não tem permissão para esta ação." });
    expect(mocks.unir).not.toHaveBeenCalled();
  });
});

describe("unirDemandas: input", () => {
  it("a merge into itself is a field error and never reaches the repository", async () => {
    const estado = await enviar({ ...PEDIDO, origemId: "42" });

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { origemId: MSG_ORIGEM_INVALIDA },
    });
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it.each(["", "0", "-3", "1.5", "abc", "1e3"])("a forged origin id (%j) is a field error", async (id) => {
    const estado = await enviar({ ...PEDIDO, origemId: id });

    expect(estado).toMatchObject({ causa: "campo", campos: { origemId: MSG_ORIGEM_INVALIDA } });
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it.each(["", "0", "-3", "1.5", "abc"])("a forged current id (%j) is a generic error", async (id) => {
    const estado = await enviar({ ...PEDIDO, demandaId: id });

    expect(estado).toMatchObject({
      tipo: "erro",
      causa: "geral",
      mensagem: "Algum dado não foi aceito. Revise e tente novamente.",
    });
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it("a missing version token is a generic error and calls nothing", async () => {
    const sem: Record<string, string> = { ...PEDIDO };
    delete sem.versao;

    const estado = await enviar(sem);

    expect(estado).toMatchObject({ tipo: "erro", causa: "geral" });
    expect(mocks.unir).not.toHaveBeenCalled();
  });
});

describe("unirDemandas: repository rules", () => {
  it("a closed current demanda (target) says 'Demanda encerrada.' and refreshes the page", async () => {
    repositorioPorId(ok({ ...ATUAL, status: "RESOLVIDA", transicoesPermitidas: [] }), ok(ORIGEM));

    const estado = await enviar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_ENCERRADA, campos: {} });
    expect(mocks.unir).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("closed by `encerradoEm` alone also counts as closed", async () => {
    repositorioPorId(ok({ ...ATUAL, encerradoEm: "2026-11-20T10:00:00Z" }), ok(ORIGEM));

    const estado = await enviar();

    expect(estado).toMatchObject({ mensagem: MSG_ENCERRADA });
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it("a closed chosen demanda is a field error on the choice, not a merge", async () => {
    repositorioPorId(ok(ATUAL), ok({ ...ORIGEM, status: "REJEITADA", transicoesPermitidas: [] }));

    const estado = await enviar();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { origemId: MSG_ORIGEM_ENCERRADA },
    });
    expect(mocks.unir).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("a chosen demanda of another category is refused, even if the browser listed it", async () => {
    repositorioPorId(ok(ATUAL), ok({ ...ORIGEM, categoria: { id: 2, codigo: "ESGOTO", nome: "Esgoto" } }));

    const estado = await enviar();

    expect(estado).toMatchObject({ causa: "campo", campos: { origemId: MSG_ORIGEM_INVALIDA } });
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it("a chosen demanda that no longer exists is a choice error, not 'demanda not found'", async () => {
    repositorioPorId(ok(ATUAL), falhou({ tipo: "naoEncontrado" }));

    const estado = await enviar();

    expect(estado).toMatchObject({ causa: "campo", campos: { origemId: MSG_ORIGEM_INVALIDA } });
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it("a forged far-away origin that exists, is open and of the same category but was never offered is refused", async () => {
    repositorioPorId(ok(ATUAL), ok({ ...ORIGEM, id: 7777 }));
    mocks.candidatasUniao.mockResolvedValue(ok([candidata(7), candidata(9)]));

    const estado = await enviar({ ...PEDIDO, origemId: "7777" });

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { origemId: MSG_ORIGEM_INVALIDA },
    });
    expect(mocks.candidatasUniao).toHaveBeenCalledWith(42, undefined);
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it("asks the repository for the candidates of the same search the user saw", async () => {
    await enviar({ ...PEDIDO, busca: "  Rua B " });

    expect(mocks.candidatasUniao).toHaveBeenCalledWith(42, "Rua B");
    expect(mocks.unir).toHaveBeenCalledTimes(1);
  });

  it("a choice only offered by a different search is refused when that search is not sent", async () => {
    mocks.candidatasUniao.mockImplementation((_id: number, q?: string) =>
      Promise.resolve(ok(q === "Rua B" ? [candidata(7)] : [])),
    );

    expect(await enviar()).toMatchObject({ causa: "campo", campos: { origemId: MSG_ORIGEM_INVALIDA } });
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it("an invalid search text is a field error and calls nothing", async () => {
    const estado = await enviar({ ...PEDIDO, busca: "a\nb" });

    expect(estado).toMatchObject({ causa: "campo", campos: { origemId: MSG_ORIGEM_INVALIDA } });
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it("a failure while listing the offered candidates becomes app text and no merge happens", async () => {
    mocks.candidatasUniao.mockResolvedValue(falhou({ tipo: "servidor" }));

    const estado = await enviar();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: "Erro no servidor. Tente novamente.",
      campos: {},
    });
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it("a current demanda that no longer exists is 'not found' and refreshes the page", async () => {
    repositorioPorId(falhou({ tipo: "naoEncontrado" }), ok(ORIGEM));

    const estado = await enviar();

    expect(estado).toMatchObject({ causa: "geral", mensagem: MSG_NAO_ENCONTRADA });
    expect(mocks.unir).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });
});

describe("unirDemandas: conflict", () => {
  it("a different version is a conflict detected before any merge, and the page data is refreshed", async () => {
    repositorioPorId(ok({ ...ATUAL, versao: "v9" }), ok(ORIGEM));

    const estado = await enviar();

    expect(estado).toEqual({ tipo: "erro", causa: "conflito", mensagem: MSG_CONFLITO, campos: {} });
    expect(mocks.unir).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("the conflict is checked before 'closed': stale data never reads as another error", async () => {
    repositorioPorId(ok({ ...ATUAL, versao: "v9", status: "RESOLVIDA", transicoesPermitidas: [] }), ok(ORIGEM));

    const estado = await enviar();

    expect(estado).toMatchObject({ causa: "conflito" });
  });

  it("a 409 from the backend on the merge is the same conflict", async () => {
    mocks.unir.mockResolvedValue(falhou({ tipo: "conflito" }));

    const estado = await enviar();

    expect(estado).toMatchObject({ tipo: "erro", causa: "conflito", mensagem: "Esta demanda mudou enquanto você editava." });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });
});

describe("unirDemandas: failures become app-owned text", () => {
  const casos: ReadonlyArray<[string, PainelFailure, string]> = [
    ["naoEncontrado", { tipo: "naoEncontrado" }, MSG_NAO_ENCONTRADA],
    ["limiteExcedido", { tipo: "limiteExcedido", segundos: 30 }, "Muitas tentativas. Aguarde 30 s."],
    ["servicoIndisponivel", { tipo: "servicoIndisponivel" }, "Serviço indisponível. Tente em instantes."],
    ["servidor", { tipo: "servidor" }, "Erro no servidor. Tente novamente."],
    ["semConexao", { tipo: "semConexao" }, "Sem conexão com o servidor. Tente novamente."],
    ["tempoEsgotado", { tipo: "tempoEsgotado" }, "O servidor demorou para responder. Tente novamente."],
    ["respostaInvalida", { tipo: "respostaInvalida" }, "O servidor enviou uma resposta inesperada. Tente novamente."],
    ["desconhecida", { tipo: "desconhecida", status: 418 }, "Não foi possível concluir a ação. Tente novamente."],
    ["acessoNegado", { tipo: "acessoNegado" }, "Você não tem permissão para esta ação."],
  ];

  it.each(casos)("%s from the merge", async (_nome, falha, mensagem) => {
    mocks.unir.mockResolvedValue(falhou(falha));

    const estado = await enviar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem, campos: {} });
    // Only "gone" refreshes the page; no other failure changes the data.
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(falha.tipo === "naoEncontrado" ? 4 : 0);
  });

  it("a backend field error on the choice shows app text, never the server's", async () => {
    mocks.unir.mockResolvedValue(
      falhou({ tipo: "requisicaoInvalida", campos: ["origemId", "campoSecretoDoServidor"] }),
    );

    const estado = await enviar();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { origemId: MSG_ORIGEM_INVALIDA },
    });
    expect(JSON.stringify(estado)).not.toContain("campoSecreto");
  });

  it("a backend validation error on a field the form does not own is the generic text", async () => {
    mocks.unir.mockResolvedValue(falhou({ tipo: "requisicaoInvalida", campos: ["versao"] }));

    const estado = await enviar();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: "Algum dado não foi aceito. Revise e tente novamente.",
      campos: {},
    });
  });

  it("does not swallow an exception of the repository", async () => {
    mocks.unir.mockRejectedValue(new Error("boom"));

    await expect(enviar()).rejects.toThrow("boom");
  });
});

function candidata(id: number, extra: Partial<CandidataUniao["demanda"]> = {}): CandidataUniao {
  return {
    demanda: {
      id,
      categoria: BURACO,
      status: "ABERTA",
      relatos: 3,
      criadoEm: "2026-11-01T10:00:00Z",
      numeroProtocolo: "SEGREDO-PROTOCOLO",
      ...extra,
    },
    distanciaMetros: 120,
  };
}

describe("buscarCandidatasUniao", () => {
  it("lists the candidates of the repository as display fields only", async () => {
    mocks.candidatasUniao.mockResolvedValue(ok([candidata(7, { endereco: "Rua B, 5", bairro: "Centro" })]));

    const resposta = await buscarCandidatasUniao(42, "");

    expect(mocks.candidatasUniao).toHaveBeenCalledWith(42, undefined);
    expect(resposta).toEqual({
      tipo: "ok",
      candidatas: [{ id: 7, endereco: "Rua B, 5", distanciaMetros: 120, relatos: 3, status: "ABERTA" }],
    });
    expect(JSON.stringify(resposta)).not.toContain("SEGREDO");
    expect(JSON.stringify(resposta)).not.toContain("Centro");
  });

  it("sends the trimmed search to the repository (the search runs on the server)", async () => {
    mocks.candidatasUniao.mockResolvedValue(ok([]));
    await buscarCandidatasUniao(42, "  Rua B  ");

    expect(mocks.candidatasUniao).toHaveBeenCalledWith(42, "Rua B");
  });

  it("drops the current demanda if the repository lists it", async () => {
    mocks.candidatasUniao.mockResolvedValue(ok([candidata(42), candidata(7)]));

    const resposta = await buscarCandidatasUniao(42, "");

    expect(resposta).toMatchObject({ tipo: "ok", candidatas: [{ id: 7 }] });
  });

  it("an empty list is a success with no candidates", async () => {
    mocks.candidatasUniao.mockResolvedValue(ok([]));

    expect(await buscarCandidatasUniao(42, "")).toEqual({ tipo: "ok", candidatas: [] });
  });

  it("runs inside the session and answers naoAutenticado with a typed result, not a redirect", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    expect(await buscarCandidatasUniao(42, "")).toEqual({ tipo: "sessaoExpirada" });
    expect(mocks.candidatasUniao).not.toHaveBeenCalled();
  });

  it("a backend 401 while listing is the same typed result", async () => {
    mocks.candidatasUniao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    expect(await buscarCandidatasUniao(42, "")).toEqual({ tipo: "sessaoExpirada" });
  });

  it.each([0, -1, 1.5, Number.NaN, 1e21])("a forged id (%j) is refused and calls nothing", async (id) => {
    const resposta = await buscarCandidatasUniao(id, "");

    expect(resposta).toEqual({ tipo: "erro", mensagem: "Algum dado não foi aceito. Revise e tente novamente." });
    expect(mocks.candidatasUniao).not.toHaveBeenCalled();
  });

  it("a non-number id is refused", async () => {
    const resposta = await buscarCandidatasUniao("42" as unknown as number, "");

    expect(resposta.tipo).toBe("erro");
    expect(mocks.candidatasUniao).not.toHaveBeenCalled();
  });

  it.each(["a".repeat(101), "a\nb"])("an invalid search (%j) is refused and calls nothing", async (busca) => {
    const resposta = await buscarCandidatasUniao(42, busca);

    expect(resposta).toEqual({ tipo: "erro", mensagem: MSG_BUSCA_INVALIDA });
    expect(mocks.candidatasUniao).not.toHaveBeenCalled();
  });

  it.each(["7K3M9QX2", "RPR.7K3M.9QX2", "codigo 7K3M9QX2"])(
    "a typed tracking code (%j) never goes to the repository (A-15)",
    async (busca) => {
      const resposta = await buscarCandidatasUniao(42, busca);

      expect(resposta).toEqual({ tipo: "erro", mensagem: MSG_BUSCA_INVALIDA });
      expect(mocks.candidatasUniao).not.toHaveBeenCalled();
    },
  );

  it("a non-string search is refused", async () => {
    const resposta = await buscarCandidatasUniao(42, 5 as unknown as string);

    expect(resposta).toEqual({ tipo: "erro", mensagem: MSG_BUSCA_INVALIDA });
  });

  it("a repository failure becomes app text, never the server's", async () => {
    mocks.candidatasUniao.mockResolvedValue(falhou({ tipo: "semConexao" }));

    expect(await buscarCandidatasUniao(42, "")).toEqual({
      tipo: "erro",
      mensagem: "Sem conexão com o servidor. Tente novamente.",
    });
  });

  it("naoEncontrado is 'Demanda não encontrada.'", async () => {
    mocks.candidatasUniao.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    expect(await buscarCandidatasUniao(42, "")).toEqual({ tipo: "erro", mensagem: MSG_NAO_ENCONTRADA });
  });

  it("does not swallow an exception of the repository", async () => {
    mocks.candidatasUniao.mockRejectedValue(new Error("boom"));

    await expect(buscarCandidatasUniao(42, "")).rejects.toThrow("boom");
  });
});
