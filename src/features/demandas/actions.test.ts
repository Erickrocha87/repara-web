// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { falhou, ok, type PainelFailure, type Resultado } from "@/server/api/falhas";
import type { SessaoPainel } from "@/server/session/dal";

import { buscarDemanda } from "./actions";
import { ESTADO_BUSCA_INICIAL, MSG_CODIGO_NAO_ENCONTRADO } from "./estado-busca";

class Redirecionou extends Error {
  constructor(readonly destino: string) {
    super(`redirect:${destino}`);
  }
}

const mocks = vi.hoisted(() => ({
  executarComSessao: vi.fn(),
  demandaPorCodigo: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (destino: string): never => {
    throw new Redirecionou(destino);
  },
}));

vi.mock("@/server/session/dal", () => ({ executarComSessao: mocks.executarComSessao }));

beforeEach(() => {
  mocks.demandaPorCodigo.mockReset();
  mocks.executarComSessao.mockReset().mockImplementation(
    (fn: (sessao: SessaoPainel) => Promise<Resultado<unknown>>) =>
      fn({
        gestor: { nome: "G", papel: "SERVIDOR_PUBLICO" },
        modo: "demo",
        repositorio: { demandaPorCodigo: mocks.demandaPorCodigo },
      } as unknown as SessaoPainel),
  );
});

function formulario(campos: Record<string, string>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

async function destinoDe(promessa: Promise<unknown>): Promise<string> {
  const erro = await promessa.catch((e: unknown) => e);
  if (!(erro instanceof Redirecionou)) throw new Error("esperava um redirect");
  return erro.destino;
}

describe("buscarDemanda", () => {
  it("sends a tracking code to the demanda without putting the code in the URL", async () => {
    mocks.demandaPorCodigo.mockResolvedValue(ok({ id: 42 }));

    const destino = await destinoDe(buscarDemanda(ESTADO_BUSCA_INICIAL, formulario({ q: " rpr-7k2m-q9xt " })));

    expect(destino).toBe("/demandas/42");
    expect(mocks.demandaPorCodigo).toHaveBeenCalledWith("7K2MQ9XT");
  });

  it("falls back to a text search (literal=1) when the code-shaped text matches no demanda", async () => {
    mocks.demandaPorCodigo.mockResolvedValue(falhou({ tipo: "naoEncontrado" }));

    const destino = await destinoDe(
      buscarDemanda(ESTADO_BUSCA_INICIAL, formulario({ q: "STAMP123", aba: "encerradas", pagina: "3" })),
    );

    expect(mocks.demandaPorCodigo).toHaveBeenCalledWith("STAMP123");
    expect(destino).toBe("/demandas?aba=encerradas&q=STAMP123&literal=1");
  });

  it("a code that DOES exist never reaches the URL, with or without the fallback", async () => {
    mocks.demandaPorCodigo.mockResolvedValue(ok({ id: 9 }));

    const destino = await destinoDe(buscarDemanda(ESTADO_BUSCA_INICIAL, formulario({ q: "7K2MQ9XT" })));

    expect(destino).toBe("/demandas/9");
    expect(destino).not.toContain("7K2M");
  });

  it("answers 'Nenhuma demanda para este código.' on an invalid lookup request, keeping the text", async () => {
    mocks.demandaPorCodigo.mockResolvedValue(falhou({ tipo: "requisicaoInvalida", campos: [] }));

    const estado = await buscarDemanda(ESTADO_BUSCA_INICIAL, formulario({ q: "7K2MQ9XT" }));

    expect(estado).toEqual({ tipo: "erro", mensagem: MSG_CODIGO_NAO_ENCONTRADO, q: "7K2MQ9XT" });
  });

  it("uses an app-owned message for other failures, never server text", async () => {
    const falha: PainelFailure = { tipo: "limiteExcedido", segundos: 7 };
    mocks.demandaPorCodigo.mockResolvedValue(falhou(falha));

    const estado = await buscarDemanda(ESTADO_BUSCA_INICIAL, formulario({ q: "7K2MQ9XT" }));

    expect(estado).toEqual({ tipo: "erro", mensagem: "Muitas tentativas. Aguarde 7 s.", q: "7K2MQ9XT" });
  });

  it("goes to the login when the backend refuses the session", async () => {
    mocks.demandaPorCodigo.mockResolvedValue(falhou({ tipo: "naoAutenticado" }));

    const destino = await destinoDe(buscarDemanda(ESTADO_BUSCA_INICIAL, formulario({ q: "7K2MQ9XT" })));

    expect(destino).toBe("/entrar?expirou=1");
  });

  it("sends any other text to the queue as q, keeping the filters and resetting the page", async () => {
    const destino = await destinoDe(
      buscarDemanda(
        ESTADO_BUSCA_INICIAL,
        formulario({ q: "Rua das Flores", aba: "encerradas", situacao: "RESOLVIDA", categoria: "2", pagina: "4" }),
      ),
    );

    expect(destino).toBe("/demandas?aba=encerradas&situacao=RESOLVIDA&categoria=2&q=Rua+das+Flores");
    expect(mocks.executarComSessao).not.toHaveBeenCalled();
  });

  it("does not call the backend for a text that is not code-shaped", async () => {
    await destinoDe(buscarDemanda(ESTADO_BUSCA_INICIAL, formulario({ q: "Avenida Brasil" })));

    expect(mocks.demandaPorCodigo).not.toHaveBeenCalled();
  });

  it("an empty search clears q", async () => {
    const destino = await destinoDe(buscarDemanda(ESTADO_BUSCA_INICIAL, formulario({ q: "  ", aba: "encerradas" })));

    expect(destino).toBe("/demandas?aba=encerradas");
  });

  it("ignores invalid hidden fields instead of reflecting them", async () => {
    const destino = await destinoDe(
      buscarDemanda(ESTADO_BUSCA_INICIAL, formulario({ q: "x", aba: "<script>", situacao: "HACK", pagina: "-1" })),
    );

    expect(destino).toBe("/demandas?q=x");
  });
});
