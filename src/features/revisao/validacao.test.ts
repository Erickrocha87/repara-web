import { describe, expect, it } from "vitest";

import { lerPedidoRevisao } from "./validacao";

function formulario(campos: Record<string, string | Blob>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

describe("lerPedidoRevisao", () => {
  it("reads an association with its candidate", () => {
    expect(
      lerPedidoRevisao(formulario({ decisao: "ASSOCIAR", ocorrenciaId: "5", demandaId: "12" })),
    ).toEqual({ ok: true, pedido: { decisao: "ASSOCIAR", ocorrenciaId: 5, demandaId: 12 } });
  });

  it("reads a 'not associate' decision and ignores a candidate sent with it", () => {
    expect(
      lerPedidoRevisao(formulario({ decisao: "NAO_ASSOCIAR", ocorrenciaId: "5", demandaId: "12" })),
    ).toEqual({ ok: true, pedido: { decisao: "NAO_ASSOCIAR", ocorrenciaId: 5 } });
  });

  it("ignores unknown fields", () => {
    const leitura = lerPedidoRevisao(
      formulario({ decisao: "NAO_ASSOCIAR", ocorrenciaId: "5", status: "RESOLVIDA", gestor: "x" }),
    );

    expect(leitura).toEqual({ ok: true, pedido: { decisao: "NAO_ASSOCIAR", ocorrenciaId: 5 } });
  });

  it.each(["", "0", "-1", "1.5", "abc", "1e3", "007", " 5", "1234567890123456"])(
    "refuses an occurrence id %j with no field to flag",
    (id) => {
      expect(lerPedidoRevisao(formulario({ decisao: "NAO_ASSOCIAR", ocorrenciaId: id }))).toEqual({
        ok: false,
        campos: [],
      });
    },
  );

  it.each(["", "associar", "ASSOCIAR ", "REVISAR", "NAO_ASSOCIAR\n"])(
    "refuses the decision word %j",
    (decisao) => {
      expect(
        lerPedidoRevisao(formulario({ decisao, ocorrenciaId: "5", demandaId: "12" })),
      ).toEqual({ ok: false, campos: [] });
    },
  );

  it("refuses a missing decision", () => {
    expect(lerPedidoRevisao(formulario({ ocorrenciaId: "5" }))).toEqual({ ok: false, campos: [] });
  });

  it.each(["", "0", "x", "2.5"])("an association with candidate id %j flags the candidate field", (id) => {
    expect(
      lerPedidoRevisao(formulario({ decisao: "ASSOCIAR", ocorrenciaId: "5", demandaId: id })),
    ).toEqual({ ok: false, campos: ["demandaId"] });
  });

  it("an association without a candidate flags the candidate field", () => {
    expect(lerPedidoRevisao(formulario({ decisao: "ASSOCIAR", ocorrenciaId: "5" }))).toEqual({
      ok: false,
      campos: ["demandaId"],
    });
  });

  it("a file in place of a string is invalid", () => {
    const arquivo = new Blob(["5"], { type: "text/plain" });

    expect(
      lerPedidoRevisao(formulario({ decisao: "NAO_ASSOCIAR", ocorrenciaId: arquivo })),
    ).toEqual({ ok: false, campos: [] });
    expect(
      lerPedidoRevisao(formulario({ decisao: "ASSOCIAR", ocorrenciaId: "5", demandaId: arquivo })),
    ).toEqual({ ok: false, campos: ["demandaId"] });
  });
});
