import { describe, expect, it } from "vitest";

import { lerPedidoSituacao, protocoloValido } from "./validacao";

function formulario(campos: Record<string, string | Blob>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

const BASE = { demandaId: "42", versao: "v1" };

describe("lerPedidoSituacao", () => {
  it("reads a status that needs no protocol", () => {
    expect(lerPedidoSituacao(formulario({ ...BASE, status: "RESOLVIDA" }))).toEqual({
      ok: true,
      pedido: { demandaId: 42, status: "RESOLVIDA", versao: "v1" },
    });
  });

  it("drops a protocol sent with a status that does not take one", () => {
    const leitura = lerPedidoSituacao(
      formulario({ ...BASE, status: "REJEITADA", numeroProtocolo: "2026/1" }),
    );

    expect(leitura).toEqual({ ok: true, pedido: { demandaId: 42, status: "REJEITADA", versao: "v1" } });
  });

  it("trims the protocol of EM_ANDAMENTO", () => {
    expect(
      lerPedidoSituacao(formulario({ ...BASE, status: "EM_ANDAMENTO", numeroProtocolo: "  2026/12345  " })),
    ).toEqual({
      ok: true,
      pedido: { demandaId: 42, status: "EM_ANDAMENTO", numeroProtocolo: "2026/12345", versao: "v1" },
    });
  });

  it.each([
    ["missing", undefined],
    ["blank", "   "],
    ["above 50 characters", "x".repeat(51)],
    ["with a line break", "2026\n1"],
    ["with a zero-width character", "2026​1"],
  ])("EM_ANDAMENTO without a valid protocol (%s) flags the protocol field", (_nome, protocolo) => {
    const campos: Record<string, string> = { ...BASE, status: "EM_ANDAMENTO" };
    if (protocolo !== undefined) campos.numeroProtocolo = protocolo;

    expect(lerPedidoSituacao(formulario(campos))).toEqual({ ok: false, campos: ["numeroProtocolo"] });
  });

  it("accepts a protocol of exactly 50 characters, counted as characters", () => {
    const protocolo = "ç".repeat(50);

    const leitura = lerPedidoSituacao(formulario({ ...BASE, status: "EM_ANDAMENTO", numeroProtocolo: protocolo }));

    expect(leitura.ok).toBe(true);
  });

  it.each(["", "NOVA", "aberta", "__proto__", "ABERTA "])("an unknown status (%j) flags the status field", (status) => {
    expect(lerPedidoSituacao(formulario({ ...BASE, status }))).toEqual({ ok: false, campos: ["status"] });
  });

  it("a missing status flags the status field", () => {
    expect(lerPedidoSituacao(formulario(BASE))).toEqual({ ok: false, campos: ["status"] });
  });

  it.each(["", "0", "-1", "1.5", "01", "1e3", "abc", "9".repeat(20)])(
    "a forged demanda id (%j) is invalid and flags no field",
    (demandaId) => {
      expect(lerPedidoSituacao(formulario({ ...BASE, demandaId, status: "RESOLVIDA" }))).toEqual({
        ok: false,
        campos: [],
      });
    },
  );

  it("a missing, empty or oversized version token is invalid", () => {
    expect(lerPedidoSituacao(formulario({ demandaId: "42", status: "RESOLVIDA" }))).toEqual({ ok: false, campos: [] });
    expect(lerPedidoSituacao(formulario({ ...BASE, versao: "", status: "RESOLVIDA" }))).toEqual({ ok: false, campos: [] });
    expect(lerPedidoSituacao(formulario({ ...BASE, versao: "v".repeat(257), status: "RESOLVIDA" }))).toEqual({
      ok: false,
      campos: [],
    });
  });

  it("a file in place of a text field is invalid", () => {
    const arquivo = new Blob(["x"], { type: "text/plain" });

    expect(lerPedidoSituacao(formulario({ ...BASE, status: arquivo }))).toEqual({ ok: false, campos: ["status"] });
    expect(lerPedidoSituacao(formulario({ demandaId: "42", versao: arquivo, status: "RESOLVIDA" }))).toEqual({
      ok: false,
      campos: [],
    });
  });

  it("ignores unknown fields such as an author or an account id", () => {
    const leitura = lerPedidoSituacao(
      formulario({ ...BASE, status: "RESOLVIDA", gestorNome: "Outro", usuarioId: "1", encerradoEm: "2020-01-01" }),
    );

    expect(leitura).toEqual({ ok: true, pedido: { demandaId: 42, status: "RESOLVIDA", versao: "v1" } });
  });
});

describe("protocoloValido", () => {
  it("accepts 1 to 50 visible characters after trimming", () => {
    expect(protocoloValido("A")).toBe(true);
    expect(protocoloValido(" 2026/12345 ")).toBe(true);
    expect(protocoloValido("")).toBe(false);
    expect(protocoloValido("   ")).toBe(false);
    expect(protocoloValido("x".repeat(50))).toBe(true);
    expect(protocoloValido("x".repeat(51))).toBe(false);
  });
});
