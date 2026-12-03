import { describe, expect, it } from "vitest";

import { lerBusca, lerPedidoUniao } from "./validacao";

function formulario(campos: Record<string, string | File>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

const PEDIDO = {
  demandaId: "42",
  origemId: "7",
  versao: "v1",
  versaoOrigem: "o1",
  confirmacao: "sim",
};

describe("lerPedidoUniao", () => {
  it("reads the ids and both versions, ignoring forged extra fields", () => {
    const leitura = lerPedidoUniao(formulario({ ...PEDIDO, categoriaId: "9", gestorNome: "X" }));

    expect(leitura).toEqual({
      ok: true,
      pedido: { demandaId: 42, origemId: 7, versao: "v1", versaoOrigem: "o1" },
      busca: "",
    });
  });

  it("reads the trimmed search text of the list the choice came from", () => {
    const leitura = lerPedidoUniao(formulario({ ...PEDIDO, busca: "  Rua B " }));

    expect(leitura).toMatchObject({ ok: true, busca: "Rua B" });
  });

  it.each(["a".repeat(101), "a\nb"])("an invalid search text (%j) flags the choice", (busca) => {
    expect(lerPedidoUniao(formulario({ ...PEDIDO, busca }))).toEqual({ ok: false, campos: ["origemId"] });
  });

  it("a file as the search text flags the choice", () => {
    expect(lerPedidoUniao(formulario({ ...PEDIDO, busca: new File(["x"], "x.txt") }))).toEqual({
      ok: false,
      campos: ["origemId"],
    });
  });

  it("refuses to merge a demanda into itself, flagging the choice", () => {
    expect(lerPedidoUniao(formulario({ ...PEDIDO, origemId: "42" }))).toEqual({
      ok: false,
      campos: ["origemId"],
    });
  });

  it.each(["", "0", "-3", "1.5", "abc", "1e3", "007", "9".repeat(20)])(
    "a forged origin id (%j) flags the choice",
    (id) => {
      expect(lerPedidoUniao(formulario({ ...PEDIDO, origemId: id }))).toEqual({
        ok: false,
        campos: ["origemId"],
      });
    },
  );

  it("a missing origin id flags the choice", () => {
    const sem: Record<string, string> = { ...PEDIDO };
    delete sem.origemId;

    expect(lerPedidoUniao(formulario(sem))).toEqual({ ok: false, campos: ["origemId"] });
  });

  it.each(["", "0", "abc", "1.5"])("a forged current id (%j) flags no field", (id) => {
    expect(lerPedidoUniao(formulario({ ...PEDIDO, demandaId: id }))).toEqual({ ok: false, campos: [] });
  });

  it("a missing, empty or oversized version flags no field", () => {
    const sem: Record<string, string> = { ...PEDIDO };
    delete sem.versao;

    expect(lerPedidoUniao(formulario(sem))).toEqual({ ok: false, campos: [] });
    expect(lerPedidoUniao(formulario({ ...PEDIDO, versao: "" }))).toEqual({ ok: false, campos: [] });
    expect(lerPedidoUniao(formulario({ ...PEDIDO, versao: "v".repeat(257) }))).toEqual({
      ok: false,
      campos: [],
    });
  });

  it("a missing, empty, oversized or non-text version of the origin flags the choice", () => {
    const sem: Record<string, string> = { ...PEDIDO };
    delete sem.versaoOrigem;
    const recusa = { ok: false, campos: ["origemId"] };

    expect(lerPedidoUniao(formulario(sem))).toEqual(recusa);
    for (const versaoOrigem of ["", "v".repeat(257), new File(["x"], "x.txt")]) {
      expect(lerPedidoUniao(formulario({ ...PEDIDO, versaoOrigem }))).toEqual(recusa);
    }
    expect(lerPedidoUniao(formulario({ ...PEDIDO, versaoOrigem: "v".repeat(256) }))).toMatchObject({
      ok: true,
    });
  });

  it("a bad current version wins over a bad version of the origin", () => {
    expect(lerPedidoUniao(formulario({ ...PEDIDO, versao: "", versaoOrigem: "" }))).toEqual({
      ok: false,
      campos: [],
    });
  });

  it.each(["", "Sim", "SIM", "sim ", "on", "true"])(
    "a confirmation that is not exactly 'sim' (%j) flags the box",
    (confirmacao) => {
      expect(lerPedidoUniao(formulario({ ...PEDIDO, confirmacao }))).toEqual({
        ok: false,
        campos: ["confirmacao"],
      });
    },
  );

  it("a missing or non-text confirmation flags the box", () => {
    const sem: Record<string, string> = { ...PEDIDO };
    delete sem.confirmacao;
    const recusa = { ok: false, campos: ["confirmacao"] };
    const arquivo = new File(["sim"], "sim");

    expect(lerPedidoUniao(formulario(sem))).toEqual(recusa);
    expect(lerPedidoUniao(formulario({ ...PEDIDO, confirmacao: arquivo }))).toEqual(recusa);
  });

  it("a bad choice or version wins over a missing confirmation", () => {
    expect(lerPedidoUniao(formulario({ ...PEDIDO, origemId: "", confirmacao: "" }))).toEqual({
      ok: false,
      campos: ["origemId"],
    });
    expect(lerPedidoUniao(formulario({ ...PEDIDO, versao: "", confirmacao: "" }))).toEqual({
      ok: false,
      campos: [],
    });
  });

  it("a file where a text is expected is invalid", () => {
    const arquivo = new File(["x"], "x.txt");

    expect(lerPedidoUniao(formulario({ ...PEDIDO, origemId: arquivo }))).toEqual({
      ok: false,
      campos: ["origemId"],
    });
    expect(lerPedidoUniao(formulario({ ...PEDIDO, versao: arquivo }))).toEqual({ ok: false, campos: [] });
  });
});

describe("lerBusca", () => {
  it("trims, and an empty text is valid (no filter)", () => {
    expect(lerBusca("  Rua A  ")).toBe("Rua A");
    expect(lerBusca("   ")).toBe("");
  });

  it("accepts up to 100 code points and refuses more", () => {
    expect(lerBusca("a".repeat(100))).toBe("a".repeat(100));
    expect(lerBusca("a".repeat(101))).toBeUndefined();
    expect(lerBusca("😀".repeat(100))).toBe("😀".repeat(100));
    expect(lerBusca("😀".repeat(101))).toBeUndefined();
  });

  it.each(["a\nb", "a\u0000b", "a​b"])("refuses control or invisible characters (%j)", (texto) => {
    expect(lerBusca(texto)).toBeUndefined();
  });

  it("drops the characters the backend refuses instead of sending them", () => {
    expect(lerBusca("Rua\u2028 B")).toBe("Rua B");
    expect(lerBusca("Rua\uE000 B\uD800")).toBe("Rua B");
    expect(lerBusca("x\u0301\u0302\u0303\u0304\u0305")).toBe(
      "x\u0301\u0302\u0303",
    );
    expect(lerBusca("\uE000")).toBe("");
    expect(lerPedidoUniao(formulario({ ...PEDIDO, busca: "Rua\uE000 B" }))).toMatchObject({
      ok: true,
      busca: "Rua B",
    });
  });

  it.each(["rua 7K3M\u20289QX2", "rua 7K3M\uE0009QX2"])(
    "refuses a tracking code that dropping a character would join (%j)",
    (texto) => {
      expect(lerBusca(texto)).toBeUndefined();
    },
  );

  it.each(["7K3M9QX2", "RPR-7K3M-9QX2", "RPR: 7K3M-9QX2", "7K3M/9QX2", "codigo 7K3M9QX2"])(
    "refuses a text carrying a tracking code (%j)",
    (texto) => {
      expect(lerBusca(texto)).toBeUndefined();
      expect(lerPedidoUniao(formulario({ ...PEDIDO, busca: texto }))).toEqual({
        ok: false,
        campos: ["origemId"],
      });
    },
  );

  it.each(["2026/0001", "2026/12345", "123/2026", "SEMOP-2026-0042", "42", "Rua das Flores, 100"])(
    "keeps the ordinary search %j",
    (texto) => {
      expect(lerBusca(texto)).toBe(texto);
    },
  );

  it.each([undefined, null, 5, {}, ["a"]])("refuses a non-string (%j)", (valor) => {
    expect(lerBusca(valor)).toBeUndefined();
  });
});
