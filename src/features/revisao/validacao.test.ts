import { describe, expect, it } from "vitest";

import { lerPedidoRevisao } from "./validacao";

function formulario(campos: Record<string, string | Blob>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

const NOVA = { decisao: "NOVA_DEMANDA", ocorrenciaId: "5", rodada: "2" };
const ASSOCIAR = { decisao: "ASSOCIAR", ocorrenciaId: "5", rodada: "2", demandaId: "12" };
const PEDIDO_NOVA = { decisao: "NOVA_DEMANDA", ocorrenciaId: 5, rodada: 2 };

describe("lerPedidoRevisao", () => {
  it("reads an association with its candidate", () => {
    expect(lerPedidoRevisao(formulario(ASSOCIAR))).toEqual({
      ok: true,
      pedido: { decisao: "ASSOCIAR", ocorrenciaId: 5, demandaId: 12, rodada: 2 },
    });
  });

  it("reads a 'new demanda' decision and ignores a candidate sent with it", () => {
    expect(lerPedidoRevisao(formulario({ ...NOVA, demandaId: "12" }))).toEqual({
      ok: true,
      pedido: PEDIDO_NOVA,
    });
    expect(lerPedidoRevisao(formulario({ ...NOVA, demandaId: "lixo" }))).toEqual({
      ok: true,
      pedido: PEDIDO_NOVA,
    });
  });

  it("reads a 'reprocess' decision and ignores a candidate sent with it", () => {
    const base = { decisao: "REPROCESSAR", ocorrenciaId: "5", rodada: "2" };
    const pedido = { decisao: "REPROCESSAR", ocorrenciaId: 5, rodada: 2 };

    for (const demandaId of ["12", "lixo", "9".repeat(10_000)]) {
      expect(lerPedidoRevisao(formulario({ ...base, demandaId }))).toEqual({ ok: true, pedido });
    }
    expect(lerPedidoRevisao(formulario(base))).toEqual({ ok: true, pedido });
  });

  it.each(["", "0", "32768", "01", "1.0"])("refuses the round %j to reprocess", (rodada) => {
    expect(
      lerPedidoRevisao(formulario({ decisao: "REPROCESSAR", ocorrenciaId: "5", rodada })),
    ).toEqual({ ok: false, campos: [] });
  });

  it("ignores unknown fields", () => {
    const leitura = lerPedidoRevisao(formulario({ ...NOVA, status: "RESOLVIDA", gestor: "x" }));

    expect(leitura).toEqual({ ok: true, pedido: PEDIDO_NOVA });
  });

  it.each(["", "0", "-1", "1.5", "abc", "1e3", "007", " 5", "1234567890123456"])(
    "refuses an occurrence id %j with no field to flag",
    (id) => {
      expect(lerPedidoRevisao(formulario({ ...NOVA, ocorrenciaId: id }))).toEqual({
        ok: false,
        campos: [],
      });
    },
  );

  it.each(["1", "32767"])("accepts the round %j", (rodada) => {
    expect(lerPedidoRevisao(formulario({ ...NOVA, rodada }))).toEqual({
      ok: true,
      pedido: { ...PEDIDO_NOVA, rodada: Number(rodada) },
    });
  });

  it.each([
    "",
    "0",
    "-1",
    "32768",
    "99999",
    "01",
    "1.0",
    "1.5",
    "1e3",
    "0x1",
    " 1",
    "1 ",
    "1\n",
    "١",
    "１",
    "abc",
    "9".repeat(100_000),
    `1${" ".repeat(100_000)}`,
  ])("refuses a round (case %#) with no field to flag", (rodada) => {
    for (const base of [NOVA, ASSOCIAR]) {
      expect(lerPedidoRevisao(formulario({ ...base, rodada }))).toEqual({ ok: false, campos: [] });
    }
  });

  it("refuses a missing round", () => {
    expect(lerPedidoRevisao(formulario({ decisao: "NOVA_DEMANDA", ocorrenciaId: "5" }))).toEqual({
      ok: false,
      campos: [],
    });
  });

  it.each([
    "",
    "associar",
    "ASSOCIAR ",
    "REVISAR",
    "NAO_ASSOCIAR",
    "NAO_ASSOCIAR\n",
    "NOVA_DEMANDA\n",
    "reprocessar",
    "REPROCESSAR ",
    "REPROCESSAR\n",
    "ASSOCIAR".repeat(10_000),
  ])("refuses the decision word (case %#)", (decisao) => {
    expect(lerPedidoRevisao(formulario({ ...ASSOCIAR, decisao }))).toEqual({
      ok: false,
      campos: [],
    });
  });

  it("refuses a missing decision", () => {
    expect(lerPedidoRevisao(formulario({ ocorrenciaId: "5", rodada: "2" }))).toEqual({
      ok: false,
      campos: [],
    });
  });

  it.each(["", "0", "x", "2.5"])("an association with candidate id %j flags the candidate field", (id) => {
    expect(lerPedidoRevisao(formulario({ ...ASSOCIAR, demandaId: id }))).toEqual({
      ok: false,
      campos: ["demandaId"],
    });
  });

  it("an association without a candidate flags the candidate field", () => {
    expect(
      lerPedidoRevisao(formulario({ decisao: "ASSOCIAR", ocorrenciaId: "5", rodada: "2" })),
    ).toEqual({ ok: false, campos: ["demandaId"] });
  });

  it("a file in place of a string is invalid", () => {
    const arquivo = new Blob(["5"], { type: "text/plain" });

    expect(lerPedidoRevisao(formulario({ ...NOVA, ocorrenciaId: arquivo }))).toEqual({
      ok: false,
      campos: [],
    });
    expect(lerPedidoRevisao(formulario({ ...NOVA, rodada: arquivo }))).toEqual({
      ok: false,
      campos: [],
    });
    expect(lerPedidoRevisao(formulario({ ...ASSOCIAR, demandaId: arquivo }))).toEqual({
      ok: false,
      campos: ["demandaId"],
    });
  });
});
