// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok, type PainelFailure, type Resultado } from "@/server/api/falhas";
import type { CandidataRevisao, DemandaResumo, ItemRevisao } from "@/server/painel/dominio";
import type { SessaoPainel } from "@/server/session/dal";

import { decidirRevisao } from "./actions";
import {
  ESTADO_REVISAO_INICIAL,
  MSG_CANDIDATA_ENCERRADA,
  MSG_CANDIDATA_INVALIDA,
  MSG_DECIDIDA,
  MSG_REVISE,
} from "./estado";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(`redirect:${destino}`);
  }
}

const mocks = vi.hoisted(() => ({
  executarComSessao: vi.fn(),
  revisao: vi.fn(),
  decidirRevisao: vi.fn(),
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

function demanda(id: number, extra: Partial<DemandaResumo> = {}): DemandaResumo {
  return { id, categoria: BURACO, status: "ABERTA", relatos: 2, criadoEm: "2026-11-01T10:00:00Z", ...extra };
}

function candidata(id: number, extra: Partial<DemandaResumo> = {}): CandidataRevisao {
  return {
    demanda: demanda(id, extra),
    scoreFinal: 0.8,
    distanciaMetros: 20,
    raioMetros: 40,
    imagens: [],
  };
}

function item(candidatas: readonly CandidataRevisao[]): ItemRevisao {
  return {
    ocorrencia: {
      id: 5,
      criadoEm: "2026-11-20T10:00:00Z",
      descricao: "Relato",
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

beforeEach(() => {
  mocks.revisao.mockReset().mockResolvedValue(ok(item([candidata(12), candidata(13)])));
  mocks.decidirRevisao.mockReset().mockResolvedValue(ok({ demandaId: 12 }));
  mocks.revalidatePath.mockReset();
  mocks.executarComSessao.mockReset().mockImplementation(
    (fn: (sessao: SessaoPainel) => Promise<Resultado<unknown>>) =>
      fn({
        gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" },
        modo: "demo",
        repositorio: { revisao: mocks.revisao, decidirRevisao: mocks.decidirRevisao },
      } as unknown as SessaoPainel),
  );
});

function formulario(campos: Record<string, string>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

const ASSOCIAR = { decisao: "ASSOCIAR", ocorrenciaId: "5", demandaId: "12" };
const NAO_ASSOCIAR = { decisao: "NAO_ASSOCIAR", ocorrenciaId: "5" };

const decidir = (campos: Record<string, string>) =>
  decidirRevisao(ESTADO_REVISAO_INICIAL, formulario(campos));

const GERAL_INVALIDO = {
  tipo: "erro",
  causa: "geral",
  mensagem: "Algum dado não foi aceito. Revise e tente novamente.",
  campos: {},
} as const;

const CAMPO = (mensagem: string) =>
  ({ tipo: "erro", causa: "campo", mensagem: MSG_REVISE, campos: { demandaId: mensagem } }) as const;

const DECIDIDA = { tipo: "erro", causa: "conflito", mensagem: MSG_DECIDIDA, campos: {} } as const;

describe("decidirRevisao: associate", () => {
  it("associates to the chosen candidate and says so", async () => {
    const estado = await decidir(ASSOCIAR);

    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);
    expect(mocks.decidirRevisao).toHaveBeenCalledWith({
      decisao: "ASSOCIAR",
      ocorrenciaId: 5,
      demandaId: 12,
    });
    expect(estado).toEqual({
      tipo: "sucesso",
      demandaId: 12,
      mensagem: "Ocorrência associada à demanda 12.",
    });
  });

  it("re-reads the occurrence before deciding", async () => {
    await decidir(ASSOCIAR);

    expect(mocks.revisao).toHaveBeenCalledWith(5);
  });

  it("reports the demanda the repository returned, not the one the browser sent", async () => {
    mocks.decidirRevisao.mockResolvedValue(ok({ demandaId: 99 }));

    expect(await decidir(ASSOCIAR)).toMatchObject({ tipo: "sucesso", demandaId: 99 });
  });

  it("revalidates the review screens, the receiving demanda, the queue and the layout (menu counters)", async () => {
    await decidir(ASSOCIAR);

    expect(mocks.revalidatePath).toHaveBeenCalledWith("/revisao", "layout");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/12");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("ignores forged extra fields (status, score, gestor, version)", async () => {
    await decidir({ ...ASSOCIAR, status: "RESOLVIDA", scoreFinal: "1", gestorNome: "Outro", versao: "x" });

    expect(mocks.decidirRevisao).toHaveBeenCalledWith({
      decisao: "ASSOCIAR",
      ocorrenciaId: 5,
      demandaId: 12,
    });
  });
});

describe("decidirRevisao: create a new demanda", () => {
  it("decides 'not associate' and says which demanda was created", async () => {
    mocks.decidirRevisao.mockResolvedValue(ok({ demandaId: 77 }));

    const estado = await decidir(NAO_ASSOCIAR);

    expect(mocks.decidirRevisao).toHaveBeenCalledWith({ decisao: "NAO_ASSOCIAR", ocorrenciaId: 5 });
    expect(estado).toEqual({
      tipo: "sucesso",
      demandaId: 77,
      mensagem: "Nova demanda 77 criada a partir da ocorrência.",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/77");
  });

  it("works with zero candidates", async () => {
    mocks.revisao.mockResolvedValue(ok(item([])));
    mocks.decidirRevisao.mockResolvedValue(ok({ demandaId: 77 }));

    expect(await decidir(NAO_ASSOCIAR)).toMatchObject({ tipo: "sucesso", demandaId: 77 });
  });

  it("does not forward a candidate sent along with 'not associate'", async () => {
    await decidir({ ...NAO_ASSOCIAR, demandaId: "12" });

    expect(mocks.decidirRevisao).toHaveBeenCalledWith({ decisao: "NAO_ASSOCIAR", ocorrenciaId: 5 });
  });
});

describe("decidirRevisao: zero candidates cannot be associated", () => {
  it("an association with no candidates is refused as a field error and calls nothing", async () => {
    mocks.revisao.mockResolvedValue(ok(item([])));

    expect(await decidir(ASSOCIAR)).toEqual(CAMPO(MSG_CANDIDATA_INVALIDA));
    expect(mocks.decidirRevisao).not.toHaveBeenCalled();
  });
});

describe("decidirRevisao: session", () => {
  it("answers naoAutenticado with a redirect and calls nothing", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    const erro = await decidir(ASSOCIAR).catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(Redirecionou);
    expect(erro).toHaveProperty("destino", "/entrar?expirou=1");
    expect(mocks.revisao).not.toHaveBeenCalled();
    expect(mocks.decidirRevisao).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("checks the session before reading the input (even a forged form needs it)", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(decidir({ decisao: "lixo" })).rejects.toBeInstanceOf(Redirecionou);

    expect(mocks.executarComSessao).toHaveBeenCalledTimes(1);
  });

  it("a backend 401 during the decision also goes to /entrar", async () => {
    mocks.decidirRevisao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(decidir(ASSOCIAR)).rejects.toHaveProperty("destino", "/entrar?expirou=1");
  });

  it("a session without permission is shown as the permission text and nothing is called", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "acessoNegado" }));

    expect(await decidir(ASSOCIAR)).toMatchObject({
      tipo: "erro",
      causa: "geral",
      mensagem: "Você não tem permissão para esta ação.",
    });
    expect(mocks.decidirRevisao).not.toHaveBeenCalled();
  });
});

describe("decidirRevisao: forged input", () => {
  it.each(["", "0", "-3", "1.5", "abc", "1e3"])(
    "a forged occurrence id (%j) is refused and calls nothing",
    async (id) => {
      expect(await decidir({ ...ASSOCIAR, ocorrenciaId: id })).toEqual(GERAL_INVALIDO);

      expect(mocks.revisao).not.toHaveBeenCalled();
      expect(mocks.decidirRevisao).not.toHaveBeenCalled();
    },
  );

  it.each(["", "associar", "REVISAR", "ASSOCIAR "])(
    "a forged decision word (%j) is refused and calls nothing",
    async (decisao) => {
      expect(await decidir({ ...ASSOCIAR, decisao })).toEqual(GERAL_INVALIDO);

      expect(mocks.decidirRevisao).not.toHaveBeenCalled();
    },
  );

  it.each(["", "0", "abc", "1.5"])("a forged candidate id (%j) is a field error and calls nothing", async (id) => {
    expect(await decidir({ ...ASSOCIAR, demandaId: id })).toEqual(CAMPO(MSG_CANDIDATA_INVALIDA));

    expect(mocks.revisao).not.toHaveBeenCalled();
    expect(mocks.decidirRevisao).not.toHaveBeenCalled();
  });

  it("a candidate the repository did not offer for this occurrence is refused (the browser's list is not trusted)", async () => {
    expect(await decidir({ ...ASSOCIAR, demandaId: "999" })).toEqual(CAMPO(MSG_CANDIDATA_INVALIDA));

    expect(mocks.decidirRevisao).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("a candidate that is closed (by status or by `encerradoEm`) is refused with its own text", async () => {
    mocks.revisao.mockResolvedValue(
      ok(item([candidata(12, { status: "RESOLVIDA" }), candidata(13, { encerradoEm: "2026-11-21T10:00:00Z" })])),
    );

    expect(await decidir(ASSOCIAR)).toEqual(CAMPO(MSG_CANDIDATA_ENCERRADA));
    expect(await decidir({ ...ASSOCIAR, demandaId: "13" })).toEqual(CAMPO(MSG_CANDIDATA_ENCERRADA));
    expect(mocks.decidirRevisao).not.toHaveBeenCalled();
  });

  it("a closed candidate does not block 'not associate'", async () => {
    mocks.revisao.mockResolvedValue(ok(item([candidata(12, { status: "RESOLVIDA" })])));

    expect(await decidir(NAO_ASSOCIAR)).toMatchObject({ tipo: "sucesso" });
  });
});

describe("decidirRevisao: conflict (someone else decided)", () => {
  it("an occurrence no longer waiting is the 'already decided' notice, with a refresh, and nothing is decided", async () => {
    mocks.revisao.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    expect(await decidir(ASSOCIAR)).toEqual(DECIDIDA);
    expect(mocks.decidirRevisao).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/revisao", "layout");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("a 409 from the backend on the decision is the same notice, with a refresh", async () => {
    mocks.decidirRevisao.mockResolvedValue(falhou({ tipo: "conflito" }));

    expect(await decidir(NAO_ASSOCIAR)).toEqual(DECIDIDA);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/revisao", "layout");
  });

  it("a 404 from the backend on the decision is the same notice, with a refresh", async () => {
    mocks.decidirRevisao.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    expect(await decidir(ASSOCIAR)).toEqual(DECIDIDA);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/revisao", "layout");
  });
});

describe("decidirRevisao: failures become app-owned text", () => {
  const casos: ReadonlyArray<[string, PainelFailure, string]> = [
    ["limiteExcedido", { tipo: "limiteExcedido", segundos: 30 }, "Muitas tentativas. Aguarde 30 s."],
    ["servicoIndisponivel", { tipo: "servicoIndisponivel" }, "Serviço indisponível. Tente em instantes."],
    ["servidor", { tipo: "servidor" }, "Erro no servidor. Tente novamente."],
    ["semConexao", { tipo: "semConexao" }, "Sem conexão com o servidor. Tente novamente."],
    ["tempoEsgotado", { tipo: "tempoEsgotado" }, "O servidor demorou para responder. Tente novamente."],
    ["respostaInvalida", { tipo: "respostaInvalida" }, "O servidor enviou uma resposta inesperada. Tente novamente."],
    ["desconhecida", { tipo: "desconhecida", status: 418 }, "Não foi possível concluir a ação. Tente novamente."],
    ["acessoNegado", { tipo: "acessoNegado" }, "Você não tem permissão para esta ação."],
    [
      "requisicaoInvalida (other field)",
      { tipo: "requisicaoInvalida", campos: ["ocorrenciaId", "segredo"] },
      "Algum dado não foi aceito. Revise e tente novamente.",
    ],
  ];

  it.each(casos)("%s from the decision", async (_nome, falha, mensagem) => {
    mocks.decidirRevisao.mockResolvedValue(falhou(falha));

    expect(await decidir(ASSOCIAR)).toEqual({ tipo: "erro", causa: "geral", mensagem, campos: {} });
    // Only "decided" and "gone" refresh the screens; no other failure changes the data.
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("a failure while reading the occurrence becomes app text and nothing is decided", async () => {
    mocks.revisao.mockResolvedValue(falhou({ tipo: "servidor" }));

    expect(await decidir(ASSOCIAR)).toMatchObject({ causa: "geral", mensagem: "Erro no servidor. Tente novamente." });
    expect(mocks.decidirRevisao).not.toHaveBeenCalled();
  });

  it("a backend field error on the candidate shows app text, never the server's", async () => {
    mocks.decidirRevisao.mockResolvedValue(
      falhou({ tipo: "requisicaoInvalida", campos: ["demandaId", "campoSecretoDoServidor"] }),
    );

    const estado = await decidir(ASSOCIAR);

    expect(estado).toEqual(CAMPO(MSG_CANDIDATA_INVALIDA));
    expect(JSON.stringify(estado)).not.toContain("campoSecreto");
  });

  it("does not swallow an exception of the repository", async () => {
    mocks.decidirRevisao.mockRejectedValue(new Error("boom"));

    await expect(decidir(ASSOCIAR)).rejects.toThrow("boom");
  });

  it("does not swallow an exception while reading the occurrence", async () => {
    mocks.revisao.mockRejectedValue(new Error("boom"));

    await expect(decidir(NAO_ASSOCIAR)).rejects.toThrow("boom");
  });
});
