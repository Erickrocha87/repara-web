import { describe, expect, it } from "vitest";

import {
  formaCanonicaProtocolo,
  lerPedidoSituacao,
  motivoValido,
  normalizarMotivo,
  protocoloValido,
  reabre,
} from "./validacao";

function formulario(campos: Record<string, string | Blob>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

const BASE = { demandaId: "42", versao: "v1" };
const VAZIO = { tipo: "vazio" };
const INVALIDO = { tipo: "invalido" };

/** Refused in both free-text fields. */
const RECUSADOS: ReadonlyArray<[string, string]> = [
  ["a line break", "a\nb"],
  ["a tab", "a\tb"],
  ["a control character", "a\u0007b"],
  ["a zero-width space", "a\u200Bb"],
  ["a bidirectional mark", "a\u202Eb"],
  ["a line separator", "a\u2028b"],
  ["a paragraph separator", "a\u2029b"],
  ["a private-use character", "a\uE000b"],
  ["an unassigned character", "a\u0378b"],
  ["a lone surrogate", "a\uD800b"],
  ["4 combining marks in a row", `q${"\u0301".repeat(4)}`],
];

/** Refused in a protocol only. */
const PREENCHIMENTOS = [
  0x034f, 0x115f, 0x1160, 0x17b4, 0x17b5, 0x180b, 0x180f, 0x2800, 0x3164, 0xffa0, 0xfe00, 0xfe0f,
  0x16fe4, 0x1d159, 0xe0000, 0xe0fff,
];

describe("lerPedidoSituacao", () => {
  it("reads a status without protocol nor reason", () => {
    expect(lerPedidoSituacao(formulario({ ...BASE, status: "RESOLVIDA" }))).toEqual({
      ok: true,
      pedido: { demandaId: 42, status: "RESOLVIDA", versao: "v1", protocolo: VAZIO, motivo: VAZIO },
    });
  });

  it.each(["ABERTA", "EM_ANDAMENTO", "RESOLVIDA", "REJEITADA"])(
    "reads the protocol and the reason for any status (%s): the action decides what applies",
    (status) => {
      const leitura = lerPedidoSituacao(
        formulario({ ...BASE, status, numeroProtocolo: "  2026/12345  ", motivo: "  Voltou  " }),
      );

      expect(leitura).toMatchObject({
        ok: true,
        pedido: {
          protocolo: { tipo: "valido", valor: "2026/12345" },
          motivo: { tipo: "valido", valor: "Voltou" },
        },
      });
    },
  );

  it("keeps the typed protocol (trimmed), not its canonical form, and the reason in NFC", () => {
    const leitura = lerPedidoSituacao(
      formulario({
        ...BASE,
        status: "EM_ANDAMENTO",
        numeroProtocolo: "\u00A0\uFF12\uFF10\uFF12\uFF16\u00A0\u00A0/1 ",
        motivo: "reabc\u0327a\u0303o",
      }),
    );

    expect(leitura).toMatchObject({
      pedido: {
        protocolo: { tipo: "valido", valor: "\uFF12\uFF10\uFF12\uFF16\u00A0\u00A0/1" },
        motivo: { tipo: "valido", valor: "reabção" },
      },
    });
  });

  it("blank text is empty; unacceptable text is invalid, without failing the whole form", () => {
    expect(
      lerPedidoSituacao(
        formulario({ ...BASE, status: "ABERTA", numeroProtocolo: " \u00A0 ", motivo: "a\nb" }),
      ),
    ).toMatchObject({ ok: true, pedido: { protocolo: VAZIO, motivo: INVALIDO } });
  });

  it("a file in place of a free-text field is invalid", () => {
    const arquivo = new Blob(["x"], { type: "text/plain" });

    expect(
      lerPedidoSituacao(
        formulario({ ...BASE, status: "ABERTA", numeroProtocolo: arquivo, motivo: arquivo }),
      ),
    ).toMatchObject({ ok: true, pedido: { protocolo: INVALIDO, motivo: INVALIDO } });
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

  it("a file in place of the status or the version is invalid", () => {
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

    expect(leitura).toEqual({
      ok: true,
      pedido: { demandaId: 42, status: "RESOLVIDA", versao: "v1", protocolo: VAZIO, motivo: VAZIO },
    });
  });
});

describe("raw size bound", () => {
  const ler = (campos: Record<string, string>) =>
    lerPedidoSituacao(formulario({ ...BASE, status: "ABERTA", ...campos }));

  it("refuses very large text that would be short after trimming or normalizing", () => {
    const espacos = " ".repeat(100_000);
    for (const valor of [`a${espacos}b`, `${espacos}a`, espacos]) {
      expect(ler({ numeroProtocolo: valor, motivo: valor })).toMatchObject({
        pedido: { protocolo: INVALIDO, motivo: INVALIDO },
      });
    }
    expect(protocoloValido(`a${espacos}b`)).toBe(false);
    expect(motivoValido(`${espacos}a`)).toBe(false);
  });

  it("is 300 UTF-16 units for the protocol and 4000 for the reason", () => {
    expect(protocoloValido(`a${" ".repeat(298)}b`)).toBe(true);
    expect(protocoloValido(`a${" ".repeat(299)}b`)).toBe(false);
    expect(motivoValido(`a${" ".repeat(3999)}`)).toBe(true);
    expect(motivoValido(`a${" ".repeat(4000)}`)).toBe(false);
  });

  it("keeps the largest accepted values under the 4096-byte request body cap", () => {
    // Three UTF-8 bytes per UTF-16 unit is the worst case of the protocol, sent as typed;
    // the reason is sent trimmed, at most 500 code points of 4 bytes.
    const numeroProtocolo = `a${"\u3000".repeat(298)}b`;
    const motivo = "\u{1F600}".repeat(500);
    const leitura = ler({ numeroProtocolo, motivo });

    expect(leitura).toMatchObject({
      pedido: { protocolo: { tipo: "valido" }, motivo: { tipo: "valido" } },
    });
    if (!leitura.ok) return;
    const { protocolo, motivo: razao } = leitura.pedido;
    if (protocolo.tipo !== "valido" || razao.tipo !== "valido") return;
    const corpo = JSON.stringify({
      status: "EM_ANDAMENTO",
      versao: Number.MAX_SAFE_INTEGER,
      numeroProtocolo: protocolo.valor,
      motivo: razao.valor,
    });
    expect(new TextEncoder().encode(corpo).length).toBeLessThan(4096);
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

  it("counts code points: an emoji is one", () => {
    expect(protocoloValido("\u{1F600}".repeat(50))).toBe(true);
    expect(protocoloValido("\u{1F600}".repeat(51))).toBe(false);
    expect(protocoloValido("ç".repeat(50))).toBe(true);
  });

  it("counts the canonical form: spaces collapse and compatibility characters expand", () => {
    expect(formaCanonicaProtocolo("\u00A0A\u00A0\u202F\u2007 B\u3000")).toBe("A B");
    expect(protocoloValido(`${"x".repeat(25)}\u00A0\u00A0\u00A0${"y".repeat(24)}`)).toBe(true);
    // U+FB01 (ligature "fi") becomes two characters under NFKC.
    expect(protocoloValido("\uFB01".repeat(25))).toBe(true);
    expect(protocoloValido("\uFB01".repeat(26))).toBe(false);
  });

  it.each(RECUSADOS)("refuses %s", (_nome, valor) => {
    expect(protocoloValido(valor)).toBe(false);
  });

  it.each(PREENCHIMENTOS)("refuses the invisible filler of code point %i", (ponto) => {
    expect(protocoloValido(`a${String.fromCodePoint(ponto)}b`)).toBe(false);
  });

  it("accepts up to 3 combining marks in a row", () => {
    expect(protocoloValido(`q${"\u0301".repeat(3)}`)).toBe(true);
  });
});

describe("motivoValido", () => {
  it("accepts 1 to 500 code points after NFC and trimming", () => {
    expect(motivoValido("x")).toBe(true);
    expect(motivoValido("")).toBe(false);
    expect(motivoValido("   ")).toBe(false);
    expect(motivoValido("x".repeat(500))).toBe(true);
    expect(motivoValido("x".repeat(501))).toBe(false);
    expect(motivoValido(`  ${"x".repeat(500)}\n`)).toBe(true);
  });

  it("counts an emoji as one and a decomposed accent after composition", () => {
    expect(motivoValido("\u{1F600}".repeat(500))).toBe(true);
    expect(motivoValido("\u{1F600}".repeat(501))).toBe(false);
    expect(motivoValido("e\u0301".repeat(500))).toBe(true);
  });

  it.each(RECUSADOS)("refuses %s", (_nome, valor) => {
    expect(motivoValido(valor)).toBe(false);
  });

  it("does not apply the protocol's filler list and keeps inner non-breaking spaces", () => {
    expect(motivoValido("a\u2800b")).toBe(true);
    expect(normalizarMotivo(" a\u00A0\u00A0b ")).toBe("a\u00A0\u00A0b");
  });
});

describe("reabre", () => {
  it("is leaving a closed status for an open one", () => {
    expect(reabre(true, "ABERTA")).toBe(true);
    expect(reabre(true, "EM_ANDAMENTO")).toBe(true);
    expect(reabre(true, "RESOLVIDA")).toBe(false);
    expect(reabre(false, "EM_ANDAMENTO")).toBe(false);
  });
});
