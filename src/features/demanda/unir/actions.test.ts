// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  falhou,
  MENSAGEM_RESULTADO_INCERTO,
  ok,
  type PainelFailure,
  type Resultado,
} from "@/server/api/falhas";
import type { CandidataUniao, DemandaDetalhe } from "@/server/painel/dominio";
import type { SessaoPainel } from "@/server/session/dal";

import { buscarCandidatasUniao, unirDemandas } from "./actions";
import {
  ESTADO_UNIAO_INICIAL,
  MSG_BUSCA_INVALIDA,
  MSG_CONFIRME,
  MSG_CONFLITO,
  MSG_ENCERRADA,
  MSG_INDISPONIVEL,
  MSG_NAO_ENCONTRADA,
  MSG_ORIGEM_INDISPONIVEL,
  MSG_ORIGEM_INVALIDA,
  MSG_REVISE,
  MSG_SO_ADMIN,
  MSG_UMA_ENCERRADA,
} from "./estado";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(`redirect:${destino}`);
  }
}

const mocks = vi.hoisted(() => ({
  executarComoAdministrador: vi.fn(),
  demanda: vi.fn(),
  unir: vi.fn(),
  candidatasUniao: vi.fn(),
  revalidatePath: vi.fn(),
  papel: { atual: "ADMINISTRADOR" as "ADMINISTRADOR" | "SERVIDOR_PUBLICO" },
}));

vi.mock("next/navigation", () => ({
  redirect: (destino: string): never => {
    throw new Redirecionou(destino);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/server/session/dal", () => ({
  executarComoAdministrador: mocks.executarComoAdministrador,
}));

const BURACO = { id: 1, codigo: "BURACO", nome: "Buraco" };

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

/** The only detail the action reads is the surviving demanda's (42). */
function sobrevivente(atual: Resultado<DemandaDetalhe>) {
  mocks.demanda.mockResolvedValue(atual);
}

/** Everything the page shows that a union (or a stale screen) changes. */
function esperarAtualizacao() {
  expect(mocks.revalidatePath.mock.calls).toEqual([
    ["/demandas/42"],
    ["/demandas/7"],
    ["/demandas"],
    ["/", "layout"],
  ]);
}

beforeEach(() => {
  mocks.demanda.mockReset();
  sobrevivente(ok(ATUAL));
  mocks.unir.mockReset().mockResolvedValue(ok(ATUAL));
  // By default the repository offers the chosen demanda (7) for the current one.
  mocks.candidatasUniao.mockReset().mockResolvedValue(ok([candidata(7)]));
  mocks.revalidatePath.mockReset();
  mocks.papel.atual = "ADMINISTRADOR";
  // Same contract as the DAL: a non-administrator never reaches `fn`.
  mocks.executarComoAdministrador.mockReset().mockImplementation(
    (fn: (sessao: SessaoPainel) => Promise<Resultado<unknown>>) =>
      mocks.papel.atual !== "ADMINISTRADOR"
        ? Promise.resolve(falhou({ tipo: "acessoNegado" }))
        : fn({
            gestor: { nome: "G", papel: "ADMINISTRADOR" },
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

const PEDIDO = {
  demandaId: "42",
  origemId: "7",
  versao: "v1",
  versaoOrigem: "o7",
  confirmacao: "sim",
};
const ENVIADO = { demandaId: 42, origemId: 7, versao: "v1", versaoOrigem: "o7" };

const enviar = (campos: Record<string, string> = PEDIDO) =>
  unirDemandas(ESTADO_UNIAO_INICIAL, formulario(campos));

describe("unirDemandas: success", () => {
  it("merges with both versions the user saw and keeps the current demanda as the survivor", async () => {
    const estado = await enviar();

    expect(mocks.unir).toHaveBeenCalledTimes(1);
    expect(mocks.unir).toHaveBeenCalledWith(ENVIADO);
    expect(estado).toEqual({
      tipo: "sucesso",
      origemId: 7,
      mensagem: "Demandas unidas: a demanda 7 foi incorporada à demanda 42.",
    });
  });

  it("re-reads the survivor and then the candidates before the merge, not the absorbed detail", async () => {
    await enviar();

    expect(mocks.demanda.mock.calls).toEqual([[42]]);
    expect(mocks.candidatasUniao.mock.calls).toEqual([[42, undefined]]);
    const ordem = [mocks.demanda, mocks.candidatasUniao, mocks.unir].map(
      (mock) => mock.mock.invocationCallOrder[0]!,
    );
    expect(ordem).toEqual([...ordem].sort((a, b) => a - b));
  });

  it("revalidates both demandas, the queue and the layout (menu counters)", async () => {
    await enviar();

    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/7");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("ignores forged extra fields (category, author, status)", async () => {
    await enviar({ ...PEDIDO, categoriaId: "9", gestorNome: "Outro", status: "RESOLVIDA" });

    expect(mocks.unir).toHaveBeenCalledWith(ENVIADO);
  });
});

describe("unirDemandas: session", () => {
  it("answers naoAutenticado with a redirect and calls nothing", async () => {
    mocks.executarComoAdministrador.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    const erro = await enviar().catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(Redirecionou);
    expect(erro).toHaveProperty("destino", "/entrar?expirou=1");
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.unir).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("the session is checked before the input is read (even a forged form needs it)", async () => {
    mocks.executarComoAdministrador.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(enviar({ demandaId: "lixo" })).rejects.toBeInstanceOf(Redirecionou);

    expect(mocks.executarComoAdministrador).toHaveBeenCalledTimes(1);
  });

  it("a backend 401 during the merge also goes to /entrar", async () => {
    mocks.unir.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(enviar()).rejects.toHaveProperty("destino", "/entrar?expirou=1");
  });

  it.each([
    ["a valid form", PEDIDO],
    ["a forged form", { demandaId: "lixo" }],
  ])(
    "a SERVIDOR_PUBLICO sending %s gets the administrators-only text and no repository call",
    async (_nome, campos: Record<string, string>) => {
      mocks.papel.atual = "SERVIDOR_PUBLICO";

      const estado = await enviar(campos);

      expect(estado).toStrictEqual({ tipo: "erro", causa: "geral", mensagem: MSG_SO_ADMIN, campos: {} });
      expect(estado).toMatchObject({ mensagem: "Só administradores podem unir demandas." });
      expect(mocks.executarComoAdministrador).toHaveBeenCalledTimes(1);
      expect(mocks.demanda).not.toHaveBeenCalled();
      expect(mocks.candidatasUniao).not.toHaveBeenCalled();
      expect(mocks.unir).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it.each(["demanda", "candidatasUniao"] as const)(
    "a backend 403 on the %s read is the same text, with no merge and no refresh",
    async (leitura) => {
      mocks[leitura].mockResolvedValue(falhou({ tipo: "acessoNegado" }));

      const estado = await enviar();

      expect(estado).toStrictEqual({ tipo: "erro", causa: "geral", mensagem: MSG_SO_ADMIN, campos: {} });
      expect(mocks.unir).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );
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

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_REVISE, campos: {} });
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.unir).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each(["", "v".repeat(257)])(
    "a bad version of the chosen demanda (%j) is a field error and refreshes nothing",
    async (versaoOrigem) => {
      const estado = await enviar({ ...PEDIDO, versaoOrigem });

      expect(estado).toEqual({
        tipo: "erro",
        causa: "campo",
        mensagem: MSG_REVISE,
        campos: { origemId: MSG_ORIGEM_INVALIDA },
      });
      expect(mocks.demanda).not.toHaveBeenCalled();
      expect(mocks.candidatasUniao).not.toHaveBeenCalled();
      expect(mocks.unir).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("a missing version of the chosen demanda is the same field error", async () => {
    const sem: Record<string, string> = { ...PEDIDO };
    delete sem.versaoOrigem;

    const estado = await enviar(sem);

    expect(estado).toMatchObject({ causa: "campo", campos: { origemId: MSG_ORIGEM_INVALIDA } });
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it("a missing version token is a generic error and calls nothing", async () => {
    const sem: Record<string, string> = { ...PEDIDO };
    delete sem.versao;

    const estado = await enviar(sem);

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_REVISE, campos: {} });
    expect(mocks.unir).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("unirDemandas: confirmation", () => {
  it.each(["", "Sim", "on", "true"])(
    "confirmacao %j is a field error on the box, with no read, merge or refresh",
    async (confirmacao) => {
      const estado = await enviar({ ...PEDIDO, confirmacao });

      expect(estado).toStrictEqual({
        tipo: "erro",
        causa: "campo",
        mensagem: MSG_REVISE,
        campos: { confirmacao: MSG_CONFIRME },
      });
      expect(MSG_CONFIRME).toBe("Confirme que a união não pode ser desfeita.");
      expect(mocks.demanda).not.toHaveBeenCalled();
      expect(mocks.candidatasUniao).not.toHaveBeenCalled();
      expect(mocks.unir).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("a missing confirmation is the same refusal", async () => {
    const sem: Record<string, string> = { ...PEDIDO };
    delete sem.confirmacao;

    const estado = await enviar(sem);

    expect(estado).toMatchObject({ campos: { confirmacao: MSG_CONFIRME } });
    expect(mocks.unir).not.toHaveBeenCalled();
  });
});

describe("unirDemandas: panel guard", () => {
  const BLOQUEIO_PROTOCOLO =
    "A demanda 7 tem protocolo. Para quem a acompanha não perder o protocolo, faça a união a partir da demanda 7.";
  const BLOQUEIO_AVANCADA =
    "A demanda 7 está em andamento e esta está aberta. Para quem a acompanha não ver a situação voltar, faça a união a partir da demanda 7.";
  const BLOQUEIO_DOS_DOIS =
    "Não é possível unir estas demandas pelo painel: nos dois sentidos, quem acompanha uma delas perderia o protocolo ou veria a situação voltar.";

  it.each<[string, Partial<DemandaDetalhe>, Partial<CandidataUniao["demanda"]>, string]>([
    ["the absorbed one has a protocol", {}, { numeroProtocolo: "SEGREDO-ORIGEM" }, BLOQUEIO_PROTOCOLO],
    ["the absorbed one is more advanced", {}, { status: "EM_ANDAMENTO" }, BLOQUEIO_AVANCADA],
    [
      "both have a protocol",
      { numeroProtocolo: "SEGREDO-ATUAL" },
      { numeroProtocolo: "SEGREDO-ORIGEM" },
      BLOQUEIO_DOS_DOIS,
    ],
  ])(
    "refuses on the fresh data when %s, without calling the port or refreshing",
    async (_nome, atual, absorvida, mensagem) => {
      sobrevivente(ok({ ...ATUAL, ...atual }));
      mocks.candidatasUniao.mockResolvedValue(ok([candidata(7, absorvida)]));

      const estado = await enviar();

      expect(estado).toStrictEqual({
        tipo: "erro",
        causa: "campo",
        mensagem: MSG_REVISE,
        campos: { origemId: mensagem },
      });
      expect(JSON.stringify(estado)).not.toContain("SEGREDO");
      expect(mocks.unir).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("allows the direction in which the survivor is ahead and has the protocol", async () => {
    sobrevivente(ok({ ...ATUAL, status: "EM_ANDAMENTO", numeroProtocolo: "SEGREDO-ATUAL" }));

    expect(await enviar()).toMatchObject({ tipo: "sucesso" });
    expect(mocks.unir).toHaveBeenCalledWith(ENVIADO);
  });

  it("a stale version of the chosen demanda wins over the guard", async () => {
    mocks.candidatasUniao.mockResolvedValue(
      ok([{ ...candidata(7, { numeroProtocolo: "P" }), versao: "o8" }]),
    );

    expect(await enviar()).toMatchObject({ causa: "conflito", atualizar: true });
    expect(mocks.unir).not.toHaveBeenCalled();
  });
});

const INDISPONIVEL = {
  tipo: "erro",
  causa: "campo",
  mensagem: MSG_REVISE,
  campos: { origemId: MSG_ORIGEM_INDISPONIVEL },
  atualizar: true,
};
const CONFLITO = { tipo: "erro", causa: "conflito", mensagem: MSG_CONFLITO, campos: {}, atualizar: true };

describe("unirDemandas: repository rules", () => {
  it("a closed current demanda (target) says 'Demanda encerrada.' and refreshes the page", async () => {
    sobrevivente(ok({ ...ATUAL, status: "RESOLVIDA", transicoesPermitidas: [] }));

    const estado = await enviar();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: MSG_ENCERRADA,
      campos: {},
      atualizar: true,
    });
    expect(mocks.candidatasUniao).not.toHaveBeenCalled();
    expect(mocks.unir).not.toHaveBeenCalled();
    esperarAtualizacao();
  });

  it("closed by `encerradoEm` alone also counts as closed", async () => {
    sobrevivente(ok({ ...ATUAL, encerradoEm: "2026-11-20T10:00:00Z" }));

    const estado = await enviar();

    expect(estado).toMatchObject({ mensagem: MSG_ENCERRADA });
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it("a choice no longer listed (closed, merged or moved) is a field error, not a merge", async () => {
    mocks.candidatasUniao.mockResolvedValue(ok([candidata(9)]));

    const estado = await enviar();

    expect(estado).toEqual(INDISPONIVEL);
    expect(mocks.unir).not.toHaveBeenCalled();
    esperarAtualizacao();
  });

  it("a listed demanda of another category is refused, even before its version", async () => {
    mocks.candidatasUniao.mockResolvedValue(
      ok([candidata(7, { categoria: { id: 2, codigo: "ESGOTO", nome: "Esgoto" } })]),
    );

    const estado = await enviar({ ...PEDIDO, versaoOrigem: "velha" });

    expect(estado).toEqual(INDISPONIVEL);
    expect(mocks.unir).not.toHaveBeenCalled();
    esperarAtualizacao();
  });

  it("a forged far-away origin that was never offered is refused", async () => {
    mocks.candidatasUniao.mockResolvedValue(ok([candidata(7), candidata(9)]));

    const estado = await enviar({ ...PEDIDO, origemId: "7777" });

    expect(estado).toEqual(INDISPONIVEL);
    expect(mocks.candidatasUniao).toHaveBeenCalledWith(42, undefined);
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it("asks the repository for the candidates of the same search the user saw", async () => {
    await enviar({ ...PEDIDO, busca: "  Rua B " });

    expect(mocks.candidatasUniao).toHaveBeenCalledWith(42, "Rua B");
    expect(mocks.unir).toHaveBeenCalledTimes(1);
  });

  it("checks the offered list with the cleaned search text", async () => {
    await enviar({ ...PEDIDO, busca: "Rua\u2028 B\uE000" });

    expect(mocks.candidatasUniao).toHaveBeenCalledWith(42, "Rua B");
  });

  it("a choice only offered by a different search is refused when that search is not sent", async () => {
    mocks.candidatasUniao.mockImplementation((_id: number, q?: string) =>
      Promise.resolve(ok(q === "Rua B" ? [candidata(7)] : [])),
    );

    expect(await enviar()).toEqual(INDISPONIVEL);
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it("an invalid search text is a field error and calls nothing", async () => {
    const estado = await enviar({ ...PEDIDO, busca: "a\nb" });

    expect(estado).toMatchObject({ causa: "campo", campos: { origemId: MSG_ORIGEM_INVALIDA } });
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.unir).not.toHaveBeenCalled();
  });

  it.each(["demanda", "candidatasUniao"] as const)(
    "a failure of the %s read becomes app text, with no merge and no refresh",
    async (leitura) => {
      mocks[leitura].mockResolvedValue(falhou({ tipo: "servidor" }));

      const estado = await enviar();

      expect(estado).toEqual({
        tipo: "erro",
        causa: "geral",
        mensagem: "Erro no servidor. Tente novamente.",
        campos: {},
      });
      expect(mocks.unir).not.toHaveBeenCalled();
      expect(mocks.revalidatePath).not.toHaveBeenCalled();
    },
  );

  it.each(["demanda", "candidatasUniao"] as const)(
    "a 404 on the %s read is 'not found' and refreshes the page",
    async (leitura) => {
      mocks[leitura].mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

      const estado = await enviar();

      expect(estado).toEqual({
        tipo: "erro",
        causa: "geral",
        mensagem: MSG_NAO_ENCONTRADA,
        campos: {},
        atualizar: true,
      });
      expect(mocks.unir).not.toHaveBeenCalled();
      esperarAtualizacao();
    },
  );

  it.each(["demanda", "candidatasUniao"] as const)(
    "a 401 on the %s read goes to /entrar",
    async (leitura) => {
      mocks[leitura].mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

      await expect(enviar()).rejects.toHaveProperty("destino", "/entrar?expirou=1");
      expect(mocks.unir).not.toHaveBeenCalled();
    },
  );
});

describe("unirDemandas: conflict", () => {
  it("a different version is a conflict detected before any merge, and the page data is refreshed", async () => {
    sobrevivente(ok({ ...ATUAL, versao: "v9" }));

    const estado = await enviar();

    expect(estado).toEqual(CONFLITO);
    expect(mocks.unir).not.toHaveBeenCalled();
    esperarAtualizacao();
  });

  it("the conflict is checked before 'closed': stale data never reads as another error", async () => {
    sobrevivente(ok({ ...ATUAL, versao: "v9", status: "RESOLVIDA", transicoesPermitidas: [] }));

    const estado = await enviar();

    expect(estado).toMatchObject({ causa: "conflito" });
  });

  it("a different version of the chosen demanda is a conflict, with no merge", async () => {
    mocks.candidatasUniao.mockResolvedValue(ok([{ ...candidata(7), versao: "o8" }]));

    const estado = await enviar();

    expect(estado).toEqual(CONFLITO);
    expect(mocks.unir).not.toHaveBeenCalled();
    esperarAtualizacao();
  });

  it("a 409 from the backend on the merge is the same conflict", async () => {
    mocks.unir.mockResolvedValue(falhou({ tipo: "conflito" }));

    const estado = await enviar();

    expect(estado).toEqual(CONFLITO);
    esperarAtualizacao();
  });

  it("a 'demanda closed' from the merge says that one of the two was closed", async () => {
    mocks.unir.mockResolvedValue(falhou({ tipo: "conflito", causa: "demandaEncerrada" }));

    const estado = await enviar();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: MSG_UMA_ENCERRADA,
      campos: {},
      atualizar: true,
    });
    esperarAtualizacao();
  });
});

describe("unirDemandas: failures become app-owned text", () => {
  const casos: ReadonlyArray<[string, PainelFailure, string]> = [
    ["limiteExcedido", { tipo: "limiteExcedido", segundos: 30 }, "Muitas tentativas. Aguarde 30 s."],
    ["servicoIndisponivel", { tipo: "servicoIndisponivel" }, "Serviço indisponível. Tente em instantes."],
    ["acessoNegado", { tipo: "acessoNegado" }, "Só administradores podem unir demandas."],
  ];

  it.each(casos)("%s from the merge", async (_nome, falha, mensagem) => {
    mocks.unir.mockResolvedValue(falhou(falha));

    const estado = await enviar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem, campos: {} });
    // None of these changes the data.
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("naoEncontrado from the merge says one of the two is gone, and refreshes", async () => {
    mocks.unir.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    const estado = await enviar();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: MSG_INDISPONIVEL,
      campos: {},
      atualizar: true,
    });
    esperarAtualizacao();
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
      atualizar: true,
    });
    expect(JSON.stringify(estado)).not.toContain("campoSecreto");
    esperarAtualizacao();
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

describe("unirDemandas: unknown outcome (WD7)", () => {
  const INCERTAS: ReadonlyArray<[string, PainelFailure, string]> = [
    ["tempoEsgotado", { tipo: "tempoEsgotado" }, "O servidor demorou para responder. Tente novamente."],
    ["semConexao", { tipo: "semConexao" }, "Sem conexão com o servidor. Tente novamente."],
    ["respostaInvalida", { tipo: "respostaInvalida" }, "O servidor enviou uma resposta inesperada. Tente novamente."],
    ["servidor", { tipo: "servidor" }, "Erro no servidor. Tente novamente."],
    ["desconhecida", { tipo: "desconhecida", status: 418 }, "Não foi possível concluir a ação. Tente novamente."],
  ];

  it.each(INCERTAS)("%s after the merge was sent: refreshes, asks to check, never resends", async (_n, falha) => {
    mocks.unir.mockResolvedValue(falhou(falha));

    const estado = await enviar();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: MENSAGEM_RESULTADO_INCERTO,
      campos: {},
      atualizar: true,
    });
    esperarAtualizacao();
    expect(mocks.unir).toHaveBeenCalledTimes(1);
  });

  it.each(INCERTAS)("%s on a read before the merge: the common text, no refresh", async (_n, falha, mensagem) => {
    const esperado = { tipo: "erro", causa: "geral", mensagem, campos: {} };

    mocks.candidatasUniao.mockResolvedValue(falhou(falha));
    expect(await enviar()).toStrictEqual(esperado);

    sobrevivente(falhou(falha));
    expect(await enviar()).toStrictEqual(esperado);

    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.unir).not.toHaveBeenCalled();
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
      ...extra,
    },
    versao: `o${id}`,
    distanciaMetros: 120,
  };
}

describe("buscarCandidatasUniao", () => {
  it("lists the candidates of the repository as display fields only", async () => {
    const extra = { endereco: "Rua B, 5", bairro: "Centro", numeroProtocolo: "SEGREDO-PROTOCOLO" };
    mocks.candidatasUniao.mockResolvedValue(ok([candidata(7, extra)]));

    const resposta = await buscarCandidatasUniao(42, "");

    expect(mocks.candidatasUniao).toHaveBeenCalledWith(42, undefined);
    expect(resposta).toStrictEqual({
      tipo: "ok",
      candidatas: [
        {
          id: 7,
          endereco: "Rua B, 5",
          numeroProtocolo: "SEGREDO-PROTOCOLO",
          versao: "o7",
          distanciaMetros: 120,
          relatos: 3,
          status: "ABERTA",
        },
      ],
    });
    expect(JSON.stringify(resposta)).not.toContain("Centro");
    expect(JSON.stringify(resposta)).not.toContain("BURACO");
    expect(JSON.stringify(resposta)).not.toContain("2026-11-01");
  });

  it("leaves out the address and protocol a candidate does not have", async () => {
    mocks.candidatasUniao.mockResolvedValue(ok([candidata(7)]));

    const resposta = await buscarCandidatasUniao(42, "");

    expect(resposta).toStrictEqual({
      tipo: "ok",
      candidatas: [{ id: 7, versao: "o7", distanciaMetros: 120, relatos: 3, status: "ABERTA" }],
    });
  });

  it("sends the search without the characters the backend refuses, and none when nothing is left", async () => {
    mocks.candidatasUniao.mockResolvedValue(ok([]));

    await buscarCandidatasUniao(42, "Rua\u2028 B\uE000");
    await buscarCandidatasUniao(42, "\uE000");

    expect(mocks.candidatasUniao.mock.calls).toEqual([
      [42, "Rua B"],
      [42, undefined],
    ]);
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

  it.each([
    ["valid arguments", 42, ""],
    ["a forged id", -1, ""],
    ["an invalid search", 42, "a\nb"],
  ])(
    "a SERVIDOR_PUBLICO with %s gets the administrators-only text and no repository call",
    async (_nome, id, busca) => {
      mocks.papel.atual = "SERVIDOR_PUBLICO";

      expect(await buscarCandidatasUniao(id, busca)).toStrictEqual({
        tipo: "erro",
        mensagem: MSG_SO_ADMIN,
      });
      expect(mocks.executarComoAdministrador).toHaveBeenCalledTimes(1);
      expect(mocks.demanda).not.toHaveBeenCalled();
      expect(mocks.candidatasUniao).not.toHaveBeenCalled();
      expect(mocks.unir).not.toHaveBeenCalled();
    },
  );

  it("a backend 403 while listing is the administrators-only text", async () => {
    mocks.candidatasUniao.mockResolvedValue(falhou({ tipo: "acessoNegado" }));

    expect(await buscarCandidatasUniao(42, "")).toStrictEqual({ tipo: "erro", mensagem: MSG_SO_ADMIN });
  });

  it("runs inside the session and answers naoAutenticado with a typed result, not a redirect", async () => {
    mocks.executarComoAdministrador.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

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
