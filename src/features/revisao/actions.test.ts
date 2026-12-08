// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  falhou,
  MENSAGEM_RESULTADO_INCERTO,
  ok,
  type PainelFailure,
  type Resultado,
} from "@/server/api/falhas";
import type { CandidataRevisao, DemandaResumo, ItemRevisao } from "@/server/painel/dominio";
import type { SessaoPainel } from "@/server/session/dal";

import { decidirRevisao } from "./actions";
import {
  ESTADO_REVISAO_INICIAL,
  MSG_CANDIDATA_ENCERRADA,
  MSG_CANDIDATA_INVALIDA,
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
      identificada: false,
      imagens: [],
      codigoRastreio: "7K2MQ9XT",
      categoria: BURACO,
    },
    rodada: 4,
    candidatas,
  };
}

beforeEach(() => {
  mocks.revisao.mockReset().mockResolvedValue(ok(item([candidata(12), candidata(13)])));
  mocks.decidirRevisao
    .mockReset()
    .mockResolvedValue(ok({ decisao: "ASSOCIAR", demandaId: 12 }));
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

const ASSOCIAR = { decisao: "ASSOCIAR", ocorrenciaId: "5", rodada: "4", demandaId: "12" };
const NOVA_DEMANDA = { decisao: "NOVA_DEMANDA", ocorrenciaId: "5", rodada: "4" };
/** What the port receives for `NOVA_DEMANDA`. */
const PEDIDO_NOVA = { decisao: "NOVA_DEMANDA", ocorrenciaId: 5, rodada: 4 };
const criada = (demandaId: number) => ok({ decisao: "NOVA_DEMANDA", demandaId });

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

// The texts of the review outcomes are asserted literally: they are the acceptance criteria.
const DECIDIDA = {
  tipo: "erro",
  causa: "conflito",
  mensagem: "Outra pessoa já decidiu esta ocorrência.",
  campos: {},
} as const;

const CONFLITO = {
  tipo: "erro",
  causa: "conflito",
  mensagem: "Esta ocorrência já foi decidida ou mudou enquanto você revisava.",
  campos: {},
} as const;

const RODADA_MUDOU = {
  tipo: "erro",
  causa: "recarregar",
  mensagem: "As candidatas desta ocorrência mudaram. Confira de novo antes de decidir.",
  campos: {},
} as const;

const INDISPONIVEL = {
  tipo: "erro",
  causa: "recarregar",
  mensagem:
    "Esta candidata não está mais disponível. A lista foi atualizada; escolha de novo.",
  campos: {},
} as const;

const ENCERRADA = CAMPO("Esta demanda foi encerrada. Escolha outra candidata.");

const REPROCESSAR = { decisao: "REPROCESSAR", ocorrenciaId: "5", rodada: "4" };

/** Only the review screens are refreshed when the user stays on the item. */
const SO_A_REVISAO = [["/revisao", "layout"]];

/** An unknown outcome: no demanda is known, and the user stays on the item (WD7). */
const INCERTO = {
  tipo: "erro",
  causa: "recarregar",
  mensagem: MENSAGEM_RESULTADO_INCERTO,
  campos: {},
  // The typed flag the screen keys on (never the text).
  incerto: true,
};
const TUDO_SEM_DEMANDA = [["/revisao", "layout"], ["/demandas"], ["/", "layout"]];

describe("decidirRevisao: associate", () => {
  it("associates to the chosen candidate and says so", async () => {
    const estado = await decidir(ASSOCIAR);

    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);
    expect(mocks.decidirRevisao).toHaveBeenCalledWith({
      decisao: "ASSOCIAR",
      ocorrenciaId: 5,
      demandaId: 12,
      rodada: 4,
    });
    expect(estado).toEqual({
      tipo: "sucesso",
      demandaId: 12,
      mensagem: "Ocorrência associada à demanda #12.",
    });
  });

  it("re-reads the occurrence before deciding", async () => {
    await decidir(ASSOCIAR);

    expect(mocks.revisao).toHaveBeenCalledWith(5);
  });

  it("reports the demanda the repository returned, not the one the browser sent", async () => {
    mocks.decidirRevisao.mockResolvedValue(ok({ decisao: "ASSOCIAR", demandaId: 99 }));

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
      rodada: 4,
    });
  });

  it("an answer without a demanda to this decision is an unknown outcome", async () => {
    mocks.decidirRevisao.mockResolvedValue(ok({ decisao: "REPROCESSAR" }));

    expect(await decidir(ASSOCIAR)).toEqual(INCERTO);
    expect(mocks.revalidatePath.mock.calls).toEqual(TUDO_SEM_DEMANDA);
    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);
  });
});

describe("decidirRevisao: reprocess", () => {
  beforeEach(() => {
    mocks.decidirRevisao.mockResolvedValue(ok({ decisao: "REPROCESSAR" }));
  });

  it("sends only the decision, the occurrence and the round, and says it was sent, with no demanda", async () => {
    const estado = await decidir({ ...REPROCESSAR, demandaId: "12" });

    expect(mocks.decidirRevisao.mock.calls).toEqual([
      [{ decisao: "REPROCESSAR", ocorrenciaId: 5, rodada: 4 }],
    ]);
    expect(estado).toStrictEqual({
      tipo: "sucesso",
      mensagem:
        "Ocorrência enviada para nova comparação automática.",
    });
  });

  it("refreshes the review screens, the queue and the counters, and no demanda", async () => {
    await decidir(REPROCESSAR);

    expect(mocks.revalidatePath.mock.calls).toEqual([
      ["/revisao", "layout"],
      ["/demandas"],
      ["/", "layout"],
    ]);
  });

  it("works with zero candidates and with only closed ones", async () => {
    mocks.revisao.mockResolvedValue(ok(item([])));
    expect(await decidir(REPROCESSAR)).toMatchObject({ tipo: "sucesso" });

    mocks.revisao.mockResolvedValue(ok(item([candidata(12, { status: "RESOLVIDA" })])));
    expect(await decidir(REPROCESSAR)).toMatchObject({ tipo: "sucesso" });
  });

  it.each([NOVA_DEMANDA, REPROCESSAR])(
    "an answer about another decision to $decisao is an unknown outcome",
    async (campos) => {
      mocks.decidirRevisao.mockResolvedValue(ok({ decisao: "ASSOCIAR", demandaId: 12 }));

      expect(await decidir(campos)).toEqual(INCERTO);
      // The demanda of the mismatched answer is not trusted.
      expect(mocks.revalidatePath.mock.calls).toEqual(TUDO_SEM_DEMANDA);
      expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);
    },
  );
});

describe("decidirRevisao: the round changed", () => {
  it.each([ASSOCIAR, NOVA_DEMANDA, REPROCESSAR])(
    "$decisao on another round stays, refreshes and sends nothing",
    async (campos) => {
      mocks.revisao.mockResolvedValue(ok({ ...item([candidata(12)]), rodada: 5 }));

      expect(await decidir(campos)).toEqual(RODADA_MUDOU);
      expect(mocks.decidirRevisao).not.toHaveBeenCalled();
      expect(mocks.revalidatePath.mock.calls).toEqual(SO_A_REVISAO);
    },
  );

  it("the round is compared before the candidate", async () => {
    mocks.revisao.mockResolvedValue(ok({ ...item([]), rodada: 5 }));

    expect(await decidir(ASSOCIAR)).toEqual(RODADA_MUDOU);
  });

  it("the port receives the form's round, after the fresh read", async () => {
    await decidir(ASSOCIAR);

    expect(mocks.decidirRevisao.mock.calls[0][0]).toMatchObject({ rodada: 4 });
    expect(mocks.revisao.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.decidirRevisao.mock.invocationCallOrder[0],
    );
  });
});

describe("decidirRevisao: privacy", () => {
  it.each<[string, () => void]>([
    ["success", () => undefined],
    ["conflict", () => mocks.decidirRevisao.mockResolvedValue(falhou({ tipo: "conflito" }))],
    ["changed round", () => mocks.revisao.mockResolvedValue(ok({ ...item([]), rodada: 9 }))],
  ])("neither the state nor the refreshed paths carry the code or the citizen text (%s)", async (_n, preparar) => {
    preparar();

    const estado = await decidir(ASSOCIAR);
    const visivel = JSON.stringify([estado, mocks.revalidatePath.mock.calls]);

    expect(visivel).not.toContain("7K2MQ9XT");
    expect(visivel).not.toContain("Relato");
  });
});

describe("decidirRevisao: create a new demanda", () => {
  it("decides 'new demanda' and says which demanda was created", async () => {
    mocks.decidirRevisao.mockResolvedValue(criada(77));

    const estado = await decidir(NOVA_DEMANDA);

    expect(mocks.decidirRevisao).toHaveBeenCalledWith(PEDIDO_NOVA);
    expect(estado).toEqual({
      tipo: "sucesso",
      demandaId: 77,
      mensagem: "Nova demanda #77 criada a partir da ocorrência.",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/77");
  });

  it("works with zero candidates", async () => {
    mocks.revisao.mockResolvedValue(ok(item([])));
    mocks.decidirRevisao.mockResolvedValue(criada(77));

    expect(await decidir(NOVA_DEMANDA)).toMatchObject({ tipo: "sucesso", demandaId: 77 });
  });

  it("does not forward a candidate sent along with 'new demanda'", async () => {
    await decidir({ ...NOVA_DEMANDA, demandaId: "12" });

    expect(mocks.decidirRevisao).toHaveBeenCalledWith(PEDIDO_NOVA);
  });
});

describe("decidirRevisao: zero candidates cannot be associated", () => {
  it("an association with no candidates asks to choose again and decides nothing", async () => {
    mocks.revisao.mockResolvedValue(ok(item([])));

    expect(await decidir(ASSOCIAR)).toEqual(INDISPONIVEL);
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

  it.each(["", "0", "01", "1.0", "32768", "abc", "9".repeat(10_000)])(
    "a forged round (case %#) is refused and calls nothing",
    async (rodada) => {
      expect(await decidir({ ...ASSOCIAR, rodada })).toEqual(GERAL_INVALIDO);

      expect(mocks.revisao).not.toHaveBeenCalled();
      expect(mocks.decidirRevisao).not.toHaveBeenCalled();
    },
  );

  it.each(["", "associar", "REVISAR", "ASSOCIAR ", "NAO_ASSOCIAR"])(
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
    expect(await decidir({ ...ASSOCIAR, demandaId: "999" })).toEqual(INDISPONIVEL);

    expect(mocks.decidirRevisao).not.toHaveBeenCalled();
    expect(mocks.revalidatePath.mock.calls).toEqual(SO_A_REVISAO);
  });

  it("a candidate that is closed (by status or by `encerradoEm`) is refused with its own text", async () => {
    mocks.revisao.mockResolvedValue(
      ok(item([candidata(12, { status: "RESOLVIDA" }), candidata(13, { encerradoEm: "2026-11-21T10:00:00Z" })])),
    );

    expect(await decidir(ASSOCIAR)).toEqual(CAMPO(MSG_CANDIDATA_ENCERRADA));
    expect(await decidir({ ...ASSOCIAR, demandaId: "13" })).toEqual(CAMPO(MSG_CANDIDATA_ENCERRADA));
    expect(mocks.decidirRevisao).not.toHaveBeenCalled();
    expect(mocks.revalidatePath.mock.calls).toEqual([...SO_A_REVISAO, ...SO_A_REVISAO]);
  });

  it("a closed candidate does not block 'new demanda'", async () => {
    mocks.revisao.mockResolvedValue(ok(item([candidata(12, { status: "RESOLVIDA" })])));
    mocks.decidirRevisao.mockResolvedValue(criada(77));

    expect(await decidir(NOVA_DEMANDA)).toMatchObject({ tipo: "sucesso" });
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

  it.each([ASSOCIAR, NOVA_DEMANDA, REPROCESSAR])(
    "a 409 from the backend on $decisao says it was decided or changed, with a refresh",
    async (campos) => {
      mocks.decidirRevisao.mockResolvedValue(falhou({ tipo: "conflito" }));

      expect(await decidir(campos)).toEqual(CONFLITO);
      expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/revisao", "layout");
      expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
    },
  );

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

  it("a backend field error on the candidate means 'reload', with app text, never the server's", async () => {
    mocks.decidirRevisao.mockResolvedValue(
      falhou({ tipo: "requisicaoInvalida", campos: ["demandaId", "campoSecretoDoServidor"] }),
    );

    const estado = await decidir(ASSOCIAR);

    expect(estado).toEqual(INDISPONIVEL);
    expect(JSON.stringify(estado)).not.toContain("campoSecreto");
    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath.mock.calls).toEqual(SO_A_REVISAO);
  });

  it.each<[string, PainelFailure]>([
    [
      "requisicaoInvalida with the cause",
      { tipo: "requisicaoInvalida", campos: ["demandaId"], causa: "demandaEncerrada" },
    ],
    ["conflito with the cause", { tipo: "conflito", causa: "demandaEncerrada" }],
  ])("a closed demanda answered as %s is the candidate field error, with a refresh", async (_n, falha) => {
    mocks.decidirRevisao.mockResolvedValue(falhou(falha));

    expect(await decidir(ASSOCIAR)).toEqual(ENCERRADA);
    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);
    expect(mocks.revalidatePath.mock.calls).toEqual(SO_A_REVISAO);
  });

  it("a conflict with a cause the review does not know is a general failure that stays", async () => {
    mocks.decidirRevisao.mockResolvedValue(falhou({ tipo: "conflito", causa: "ocorrenciaUnica" }));

    expect(await decidir(ASSOCIAR)).toMatchObject({ tipo: "erro", causa: "geral" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("does not swallow an exception of the repository", async () => {
    mocks.decidirRevisao.mockRejectedValue(new Error("boom"));

    await expect(decidir(ASSOCIAR)).rejects.toThrow("boom");
  });

  it("does not swallow an exception while reading the occurrence", async () => {
    mocks.revisao.mockRejectedValue(new Error("boom"));

    await expect(decidir(NOVA_DEMANDA)).rejects.toThrow("boom");
  });
});

describe("decidirRevisao: unknown outcome (WD7)", () => {
  const INCERTAS: ReadonlyArray<[string, PainelFailure, string]> = [
    ["tempoEsgotado", { tipo: "tempoEsgotado" }, "O servidor demorou para responder. Tente novamente."],
    ["semConexao", { tipo: "semConexao" }, "Sem conexão com o servidor. Tente novamente."],
    ["respostaInvalida", { tipo: "respostaInvalida" }, "O servidor enviou uma resposta inesperada. Tente novamente."],
    ["servidor", { tipo: "servidor" }, "Erro no servidor. Tente novamente."],
    ["desconhecida", { tipo: "desconhecida", status: 418 }, "Não foi possível concluir a ação. Tente novamente."],
  ];

  it.each(INCERTAS)("%s after the decision was sent: refreshes, asks to check, never resends", async (_n, falha) => {
    mocks.decidirRevisao.mockResolvedValue(falhou(falha));

    expect(await decidir(ASSOCIAR)).toEqual(INCERTO);
    expect(mocks.revalidatePath.mock.calls).toEqual(TUDO_SEM_DEMANDA);
    expect(mocks.decidirRevisao).toHaveBeenCalledTimes(1);
  });

  it.each(INCERTAS)("%s on the read before the decision: the common text, no refresh", async (_n, falha, mensagem) => {
    mocks.revisao.mockResolvedValue(falhou(falha));

    expect(await decidir(ASSOCIAR)).toEqual({ tipo: "erro", causa: "geral", mensagem, campos: {} });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.decidirRevisao).not.toHaveBeenCalled();
  });
});
