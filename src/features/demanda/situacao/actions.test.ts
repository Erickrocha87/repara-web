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

import { alterarSituacao } from "./actions";
import {
  ESTADO_SITUACAO_INICIAL,
  MSG_CONFLITO,
  MSG_ENCERRADA,
  MSG_MOTIVO_INVALIDO,
  MSG_MOTIVO_OBRIGATORIO,
  MSG_NAO_ENCONTRADA,
  MSG_PROTOCOLO_DEFINIDO,
  MSG_PROTOCOLO_EM_USO,
  MSG_PROTOCOLO_INVALIDO,
  MSG_PROTOCOLO_OBRIGATORIO,
  MSG_REVISE,
  MSG_SEM_OPCOES,
  MSG_STATUS_INVALIDO,
  MSG_TRANSICAO_INVALIDA,
} from "./estado";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(`redirect:${destino}`);
  }
}

const mocks = vi.hoisted(() => ({
  executarComSessao: vi.fn(),
  demanda: vi.fn(),
  alterarSituacao: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (destino: string): never => {
    throw new Redirecionou(destino);
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/server/session/dal", () => ({ executarComSessao: mocks.executarComSessao }));

const ATUAL: DemandaDetalhe = {
  id: 42,
  categoria: { id: 1, codigo: "BURACO", nome: "Buraco" },
  status: "ABERTA",
  relatos: 2,
  criadoEm: "2026-11-12T15:00:00Z",
  raioAgrupamentoMetros: 40,
  historico: [],
  unioes: [],
  transicoesPermitidas: ["EM_ANDAMENTO", "REJEITADA"],
  versao: "v1",
  totalOcorrencias: 2,
};

const ALTERADA: DemandaDetalhe = { ...ATUAL, status: "EM_ANDAMENTO", numeroProtocolo: "2026/1", versao: "v2" };

beforeEach(() => {
  mocks.demanda.mockReset().mockResolvedValue(ok(ATUAL));
  mocks.alterarSituacao.mockReset().mockResolvedValue(ok(ALTERADA));
  mocks.revalidatePath.mockReset();
  mocks.executarComSessao.mockReset().mockImplementation(
    (fn: (sessao: SessaoPainel) => Promise<Resultado<unknown>>) =>
      fn({
        gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" },
        modo: "demo",
        repositorio: { demanda: mocks.demanda, alterarSituacao: mocks.alterarSituacao },
      } as unknown as SessaoPainel),
  );
});

function formulario(campos: Record<string, string>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

const PEDIDO = { demandaId: "42", versao: "v1", status: "EM_ANDAMENTO", numeroProtocolo: " 2026/1 " };

const enviar = (campos: Record<string, string> = PEDIDO) =>
  alterarSituacao(ESTADO_SITUACAO_INICIAL, formulario(campos));

describe("alterarSituacao: success", () => {
  it("changes the status with the trimmed protocol and the version the user saw", async () => {
    const estado = await enviar();

    expect(mocks.alterarSituacao).toHaveBeenCalledTimes(1);
    expect(mocks.alterarSituacao).toHaveBeenCalledWith({
      demandaId: 42,
      status: "EM_ANDAMENTO",
      numeroProtocolo: "2026/1",
      versao: "v1",
    });
    expect(estado).toEqual({
      tipo: "sucesso",
      status: "EM_ANDAMENTO",
      mensagem: "Situação alterada para Em andamento.",
    });
  });

  it("revalidates the detail, the queue and the layout (menu counters)", async () => {
    await enviar();

    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("announces the status the repository confirmed, not the one requested", async () => {
    mocks.alterarSituacao.mockResolvedValue(ok({ ...ALTERADA, status: "RESOLVIDA" }));

    const estado = await enviar();

    expect(estado).toMatchObject({ tipo: "sucesso", status: "RESOLVIDA", mensagem: "Situação alterada para Resolvida." });
  });

  it("sends an optional protocol with another status when the demanda has none", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, transicoesPermitidas: ["RESOLVIDA"] }));

    await enviar({ ...PEDIDO, status: "RESOLVIDA", numeroProtocolo: " 2026/2 " });

    expect(mocks.alterarSituacao).toHaveBeenCalledWith({
      demandaId: 42,
      status: "RESOLVIDA",
      numeroProtocolo: "2026/2",
      versao: "v1",
    });
  });

  it("sends no protocol when the optional one is blank", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, transicoesPermitidas: ["RESOLVIDA"] }));

    await enviar({ ...PEDIDO, status: "RESOLVIDA", numeroProtocolo: "  " });

    expect(mocks.alterarSituacao).toHaveBeenCalledWith({ demandaId: 42, status: "RESOLVIDA", versao: "v1" });
  });

  it.each(["EM_ANDAMENTO", "REJEITADA"])(
    "never sends a protocol when the fresh demanda has one (%s), valid or not",
    async (status) => {
      mocks.demanda.mockResolvedValue(ok({ ...ATUAL, numeroProtocolo: "2026/9" }));

      for (const numeroProtocolo of ["FORJADO", "a\nb", ""]) {
        await enviar({ ...PEDIDO, status, numeroProtocolo });
        expect(mocks.alterarSituacao).toHaveBeenLastCalledWith({ demandaId: 42, status, versao: "v1" });
      }
      expect(mocks.alterarSituacao).toHaveBeenCalledTimes(3);
    },
  );

  it("drops a reason on a transition that is not a reopening, even an invalid one", async () => {
    for (const motivo of ["Motivo forjado", "a\nb", "x".repeat(501)]) {
      const estado = await enviar({ ...PEDIDO, motivo });

      expect(estado).toMatchObject({ tipo: "sucesso" });
      expect(mocks.alterarSituacao).toHaveBeenLastCalledWith({
        demandaId: 42,
        status: "EM_ANDAMENTO",
        numeroProtocolo: "2026/1",
        versao: "v1",
      });
    }
  });

  it("never echoes the protocol or the reason in the returned state", async () => {
    mocks.alterarSituacao.mockResolvedValue(falhou({ tipo: "servidor" }));

    const estado = await enviar({ ...PEDIDO, numeroProtocolo: "SEGREDO-P", motivo: "SEGREDO-M" });

    expect(JSON.stringify(estado)).not.toContain("SEGREDO");
  });

  it("ignores forged extra fields (author, account, dates)", async () => {
    await enviar({ ...PEDIDO, gestorNome: "Outro", usuarioId: "7", encerradoEm: "2020-01-01" });

    expect(mocks.alterarSituacao).toHaveBeenCalledWith({
      demandaId: 42,
      status: "EM_ANDAMENTO",
      numeroProtocolo: "2026/1",
      versao: "v1",
    });
  });
});

describe("alterarSituacao: session", () => {
  it("runs inside the session callback and answers naoAutenticado with a redirect, calling nothing", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    const erro = await enviar().catch((e: unknown) => e);

    expect(erro).toBeInstanceOf(Redirecionou);
    expect(erro).toHaveProperty("destino", "/entrar?expirou=1");
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("the session is checked before the input is read (even a forged form needs it)", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(enviar({ demandaId: "lixo" })).rejects.toBeInstanceOf(Redirecionou);

    expect(mocks.executarComSessao).toHaveBeenCalledTimes(1);
  });

  it("a backend 401 during the change also goes to /entrar", async () => {
    mocks.alterarSituacao.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    await expect(enviar()).rejects.toHaveProperty("destino", "/entrar?expirou=1");
  });

  it("a session without permission is shown as the permission text", async () => {
    mocks.executarComSessao.mockResolvedValue(falhou({ tipo: "acessoNegado" }));

    const estado = await enviar();

    expect(estado).toMatchObject({ tipo: "erro", causa: "geral", mensagem: "Você não tem permissão para esta ação." });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });
});

describe("alterarSituacao: input and transitions", () => {
  it("EM_ANDAMENTO without a protocol is a field error and never reaches the repository", async () => {
    const estado = await enviar({ ...PEDIDO, numeroProtocolo: "   " });

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { numeroProtocolo: MSG_PROTOCOLO_OBRIGATORIO },
    });
    // The requirement comes from the fresh read; nothing is changed or refreshed.
    expect(mocks.demanda).toHaveBeenCalledWith(42);
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("a protocol above 50 characters is a field error", async () => {
    const estado = await enviar({ ...PEDIDO, numeroProtocolo: "x".repeat(51) });

    expect(estado).toMatchObject({ causa: "campo", campos: { numeroProtocolo: MSG_PROTOCOLO_INVALIDO } });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });

  it("an invalid optional protocol is a field error, not silently dropped", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, transicoesPermitidas: ["RESOLVIDA"] }));

    const estado = await enviar({ ...PEDIDO, status: "RESOLVIDA", numeroProtocolo: "a\u200Bb" });

    expect(estado).toMatchObject({ causa: "campo", campos: { numeroProtocolo: MSG_PROTOCOLO_INVALIDO } });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });

  it("an unknown status is a field error on the status", async () => {
    const estado = await enviar({ ...PEDIDO, status: "NOVA" });

    expect(estado).toMatchObject({ causa: "campo", campos: { status: MSG_STATUS_INVALIDO } });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });

  it("a status outside transicoesPermitidas of the repository is refused, even if the browser listed it", async () => {
    const estado = await enviar({ ...PEDIDO, status: "RESOLVIDA", numeroProtocolo: "" });

    expect(estado).toMatchObject({ tipo: "erro", causa: "campo", campos: { status: MSG_STATUS_INVALIDO } });
    expect(mocks.demanda).toHaveBeenCalledWith(42);
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });

  it("a closed demanda (no transitions) says 'Demanda encerrada.' and refreshes the page", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, status: "RESOLVIDA", transicoesPermitidas: [] }));

    const estado = await enviar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_ENCERRADA, campos: {} });
    expect(MSG_ENCERRADA).toBe("Demanda encerrada.");
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("an open demanda with no transitions says there is none and refreshes the page", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, transicoesPermitidas: [] }));

    const estado = await enviar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem: MSG_SEM_OPCOES, campos: {} });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it.each(["", "0", "-3", "1.5", "abc"])("a forged id (%j) is a generic error and calls nothing", async (id) => {
    const estado = await enviar({ ...PEDIDO, demandaId: id });

    expect(estado).toMatchObject({ tipo: "erro", causa: "geral", mensagem: "Algum dado não foi aceito. Revise e tente novamente." });
    expect(mocks.demanda).not.toHaveBeenCalled();
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });

  it("a missing version token is a generic error and calls nothing", async () => {
    const semVersao: Record<string, string> = { ...PEDIDO };
    delete semVersao.versao;

    const estado = await enviar(semVersao);

    expect(estado).toMatchObject({ tipo: "erro", causa: "geral" });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });
});

describe("alterarSituacao: conflict", () => {
  it("a different version is a conflict detected before any change, and the page data is refreshed", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, versao: "v9" }));

    const estado = await enviar();

    expect(estado).toEqual({ tipo: "erro", causa: "conflito", mensagem: MSG_CONFLITO, campos: {} });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("the conflict is checked before the transition: stale data never reads as 'invalid status'", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, versao: "v9", transicoesPermitidas: [] }));

    const estado = await enviar();

    expect(estado).toMatchObject({ causa: "conflito" });
  });

  it("a 409 from the backend on the change is the same conflict", async () => {
    mocks.alterarSituacao.mockResolvedValue(falhou({ tipo: "conflito" }));

    const estado = await enviar();

    expect(estado).toMatchObject({ tipo: "erro", causa: "conflito", mensagem: "Esta demanda mudou enquanto você editava." });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });
});

describe("alterarSituacao: reopening", () => {
  const ENCERRADA: DemandaDetalhe = {
    ...ATUAL,
    status: "RESOLVIDA",
    encerradoEm: "2026-11-20T15:00:00Z",
    numeroProtocolo: "2026/9",
    transicoesPermitidas: ["ABERTA", "EM_ANDAMENTO"],
  };

  beforeEach(() => {
    mocks.demanda.mockResolvedValue(ok(ENCERRADA));
    mocks.alterarSituacao.mockResolvedValue(ok({ ...ATUAL, versao: "v2" }));
  });

  const reabrir = (extra: Record<string, string> = {}) =>
    enviar({ demandaId: "42", versao: "v1", status: "ABERTA", ...extra });

  it.each(["ABERTA", "EM_ANDAMENTO"])("reopens to %s with the normalized reason", async (status) => {
    await reabrir({ status, motivo: "  O buraco abriu de novo c\u0327  " });

    expect(mocks.alterarSituacao).toHaveBeenCalledWith({
      demandaId: 42,
      status,
      versao: "v1",
      motivo: "O buraco abriu de novo ç",
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("decides by the fresh status: `encerradoEm` on an open status is not a reopening", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ENCERRADA, status: "ABERTA", transicoesPermitidas: ["EM_ANDAMENTO"] }));

    const estado = await reabrir({ status: "EM_ANDAMENTO", motivo: "Voltou" });

    expect(estado).toMatchObject({ tipo: "sucesso" });
    expect(mocks.alterarSituacao).toHaveBeenCalledWith({ demandaId: 42, status: "EM_ANDAMENTO", versao: "v1" });
  });

  it("decides by the fresh status: a closed status without `encerradoEm` needs the reason", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ENCERRADA, encerradoEm: undefined }));

    const estado = await reabrir();

    expect(estado).toMatchObject({ campos: { motivo: MSG_MOTIVO_OBRIGATORIO } });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });

  it("refuses an oversized protocol or reason without calling the change", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ENCERRADA, numeroProtocolo: undefined }));
    const enorme = `a${" ".repeat(100_000)}b`;

    const estado = await reabrir({ numeroProtocolo: enorme, motivo: enorme });

    expect(estado).toMatchObject({
      campos: { numeroProtocolo: MSG_PROTOCOLO_INVALIDO, motivo: MSG_MOTIVO_INVALIDO },
    });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });

  it.each([undefined, "", "   "])("a missing reason (%j) is a field error and nothing is changed", async (motivo) => {
    const estado = await reabrir(motivo === undefined ? {} : { motivo });

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { motivo: MSG_MOTIVO_OBRIGATORIO },
    });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it.each(["a\nb", "a\u200Bb", "a\u2028b", "x".repeat(501)])(
    "an invalid reason is a field error and nothing is changed",
    async (motivo) => {
      const estado = await reabrir({ motivo });

      expect(estado).toMatchObject({ causa: "campo", campos: { motivo: MSG_MOTIVO_INVALIDO } });
      expect(mocks.alterarSituacao).not.toHaveBeenCalled();
    },
  );

  it("reopening to EM_ANDAMENTO without any protocol requires both fields", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ENCERRADA, numeroProtocolo: undefined }));

    const estado = await reabrir({ status: "EM_ANDAMENTO" });

    expect(estado).toMatchObject({
      campos: { numeroProtocolo: MSG_PROTOCOLO_OBRIGATORIO, motivo: MSG_MOTIVO_OBRIGATORIO },
    });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });

  it("reopening to EM_ANDAMENTO without a protocol sends both when given", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ENCERRADA, numeroProtocolo: undefined }));

    await reabrir({ status: "EM_ANDAMENTO", numeroProtocolo: "2026/3", motivo: "Voltou" });

    expect(mocks.alterarSituacao).toHaveBeenCalledWith({
      demandaId: 42,
      status: "EM_ANDAMENTO",
      versao: "v1",
      numeroProtocolo: "2026/3",
      motivo: "Voltou",
    });
  });

  it("a status outside the fresh reopening targets is refused", async () => {
    const estado = await reabrir({ status: "REJEITADA", motivo: "Voltou" });

    expect(estado).toMatchObject({ causa: "campo", campos: { status: MSG_STATUS_INVALIDO } });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });

  it("a reason refused by the backend shows on the field", async () => {
    mocks.alterarSituacao.mockResolvedValue(falhou({ tipo: "requisicaoInvalida", campos: ["motivo"] }));

    const estado = await reabrir({ motivo: "Voltou" });

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { motivo: MSG_MOTIVO_INVALIDO },
    });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

describe("alterarSituacao: refusals with a cause", () => {
  it("a protocol already in use is a field error, without refreshing the page", async () => {
    mocks.alterarSituacao.mockResolvedValue(falhou({ tipo: "conflito", causa: "protocoloEmUso" }));

    const estado = await enviar();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { numeroProtocolo: MSG_PROTOCOLO_EM_USO },
    });
    expect(MSG_PROTOCOLO_EM_USO).toBe("Este protocolo já está em uso em outra demanda.");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  const antigos: ReadonlyArray<[string, PainelFailure, string]> = [
    ["protocoloDefinido", { tipo: "conflito", causa: "protocoloDefinido" }, "Esta demanda já tem um protocolo oficial."],
    [
      "transicaoInvalida",
      { tipo: "requisicaoInvalida", campos: [], causa: "transicaoInvalida" },
      "Esta mudança de situação não é mais permitida.",
    ],
    ["demandaEncerrada", { tipo: "conflito", causa: "demandaEncerrada" }, MSG_CONFLITO],
    ["ocorrenciaUnica", { tipo: "conflito", causa: "ocorrenciaUnica" }, MSG_CONFLITO],
  ];

  it.each(antigos)("%s is a summary and refreshes the page", async (_nome, falha, mensagem) => {
    mocks.alterarSituacao.mockResolvedValue(falhou(falha));

    const estado = await enviar();

    expect(estado).toEqual({ tipo: "erro", causa: "conflito", mensagem, campos: {} });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });

  it("the exported texts are the ones of the acceptance criteria", () => {
    expect(MSG_PROTOCOLO_DEFINIDO).toBe("Esta demanda já tem um protocolo oficial.");
    expect(MSG_TRANSICAO_INVALIDA).toBe("Esta mudança de situação não é mais permitida.");
  });
});

describe("alterarSituacao: failures become app-owned text", () => {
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
    [
      "gestorNaoAutorizado",
      { tipo: "gestorNaoAutorizado" },
      "Sua conta Google não tem acesso ao painel. Peça a um administrador.",
    ],
  ];

  // The unknown outcomes of the change have their own text and refresh (below, WD7).
  const conhecidos = casos.filter(
    ([nome]) => !["servidor", "semConexao", "tempoEsgotado", "respostaInvalida", "desconhecida"].includes(nome),
  );

  it.each(conhecidos)("%s from the change", async (_nome, falha, mensagem) => {
    mocks.alterarSituacao.mockResolvedValue(falhou(falha));

    const estado = await enviar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem, campos: {} });
    // Only "gone" refreshes the page (3 paths); no other failure changes the data.
    expect(mocks.revalidatePath).toHaveBeenCalledTimes(falha.tipo === "naoEncontrado" ? 3 : 0);
  });

  it.each(casos)("%s from the read before the change", async (_nome, falha, mensagem) => {
    mocks.demanda.mockResolvedValue(falhou(falha));

    const estado = await enviar();

    expect(estado).toMatchObject({ tipo: "erro", causa: "geral", mensagem });
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });

  it("naoEncontrado also refreshes the page (the demanda is gone)", async () => {
    mocks.demanda.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    await enviar();

    expect(mocks.revalidatePath).toHaveBeenCalledWith("/demandas/42");
  });

  it("a backend field error shows on the known field with app text, never the server's", async () => {
    mocks.alterarSituacao.mockResolvedValue(
      falhou({ tipo: "requisicaoInvalida", campos: ["numeroProtocolo", "campoSecretoDoServidor"] }),
    );

    const estado = await enviar();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "campo",
      mensagem: MSG_REVISE,
      campos: { numeroProtocolo: MSG_PROTOCOLO_INVALIDO },
    });
    expect(JSON.stringify(estado)).not.toContain("campoSecreto");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("a backend field error on an empty optional protocol says it is required", async () => {
    mocks.demanda.mockResolvedValue(ok({ ...ATUAL, transicoesPermitidas: ["RESOLVIDA"] }));
    mocks.alterarSituacao.mockResolvedValue(
      falhou({ tipo: "requisicaoInvalida", campos: ["numeroProtocolo"] }),
    );

    const estado = await enviar({ ...PEDIDO, status: "RESOLVIDA", numeroProtocolo: "" });

    expect(estado).toMatchObject({ campos: { numeroProtocolo: MSG_PROTOCOLO_OBRIGATORIO } });
  });

  it("a backend validation error on a field the form does not own is the generic text", async () => {
    mocks.alterarSituacao.mockResolvedValue(falhou({ tipo: "requisicaoInvalida", campos: ["versao"] }));

    const estado = await enviar();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: "Algum dado não foi aceito. Revise e tente novamente.",
      campos: {},
    });
  });

  it("does not swallow an exception of the repository", async () => {
    mocks.alterarSituacao.mockRejectedValue(new Error("boom"));

    await expect(enviar()).rejects.toThrow("boom");
  });
});

describe("alterarSituacao: unknown outcome (WD7)", () => {
  const INCERTAS: ReadonlyArray<[string, PainelFailure, string]> = [
    ["tempoEsgotado", { tipo: "tempoEsgotado" }, "O servidor demorou para responder. Tente novamente."],
    ["semConexao", { tipo: "semConexao" }, "Sem conexão com o servidor. Tente novamente."],
    ["respostaInvalida", { tipo: "respostaInvalida" }, "O servidor enviou uma resposta inesperada. Tente novamente."],
    ["servidor", { tipo: "servidor" }, "Erro no servidor. Tente novamente."],
    ["desconhecida", { tipo: "desconhecida", status: 418 }, "Não foi possível concluir a ação. Tente novamente."],
  ];

  it.each(INCERTAS)("%s after the change was sent: refreshes, asks to check, never resends", async (_n, falha) => {
    mocks.alterarSituacao.mockResolvedValue(falhou(falha));

    const estado = await enviar();

    expect(estado).toEqual({
      tipo: "erro",
      causa: "geral",
      mensagem: MENSAGEM_RESULTADO_INCERTO,
      campos: {},
    });
    expect(mocks.revalidatePath.mock.calls).toEqual([["/demandas/42"], ["/demandas"], ["/", "layout"]]);
    expect(mocks.alterarSituacao).toHaveBeenCalledTimes(1);
  });

  it.each(INCERTAS)("%s on the read before the change: the common text, no refresh", async (_n, falha, mensagem) => {
    mocks.demanda.mockResolvedValue(falhou(falha));

    const estado = await enviar();

    expect(estado).toEqual({ tipo: "erro", causa: "geral", mensagem, campos: {} });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.alterarSituacao).not.toHaveBeenCalled();
  });
});
