import { describe, expect, it } from "vitest";

import { lerPedidoCategoria, lerPedidoSeparar } from "./validacao";

function formulario(campos: Record<string, string | File>): FormData {
  const dados = new FormData();
  for (const [chave, valor] of Object.entries(campos)) dados.set(chave, valor);
  return dados;
}

const BASE = { demandaId: "42", ocorrenciaId: "13", versao: "v1" };

describe("lerPedidoSeparar", () => {
  it("reads the ids and the version, ignoring forged extra fields", () => {
    const leitura = lerPedidoSeparar(formulario({ ...BASE, categoriaId: "9", status: "RESOLVIDA" }));

    expect(leitura).toEqual({ ok: true, pedido: { demandaId: 42, ocorrenciaId: 13, versao: "v1" } });
  });

  it.each(["demandaId", "ocorrenciaId", "versao"])("a missing %s flags no field", (campo) => {
    const sem: Record<string, string> = { ...BASE };
    delete sem[campo];

    expect(lerPedidoSeparar(formulario(sem))).toEqual({ ok: false, campos: [] });
  });

  it.each(["", "0", "-3", "1.5", "abc", "1e3", "007", "9".repeat(20)])("a forged id (%j) flags no field", (id) => {
    expect(lerPedidoSeparar(formulario({ ...BASE, ocorrenciaId: id }))).toEqual({ ok: false, campos: [] });
    expect(lerPedidoSeparar(formulario({ ...BASE, demandaId: id }))).toEqual({ ok: false, campos: [] });
  });

  it("an empty or oversized version is invalid", () => {
    expect(lerPedidoSeparar(formulario({ ...BASE, versao: "" }))).toEqual({ ok: false, campos: [] });
    expect(lerPedidoSeparar(formulario({ ...BASE, versao: "v".repeat(257) }))).toEqual({ ok: false, campos: [] });
  });

  it("a file where a text is expected is invalid", () => {
    const arquivo = new File(["x"], "x.txt");

    expect(lerPedidoSeparar(formulario({ ...BASE, ocorrenciaId: arquivo }))).toEqual({ ok: false, campos: [] });
    expect(lerPedidoSeparar(formulario({ ...BASE, versao: arquivo }))).toEqual({ ok: false, campos: [] });
  });
});

describe("lerPedidoCategoria", () => {
  it("reads the category too", () => {
    expect(lerPedidoCategoria(formulario({ ...BASE, categoriaId: "2" }))).toEqual({
      ok: true,
      pedido: { demandaId: 42, ocorrenciaId: 13, versao: "v1", categoriaId: 2 },
    });
  });

  it.each(["", "0", "-1", "1.5", "abc", "1e3"])("a forged category (%j) flags the category field", (id) => {
    expect(lerPedidoCategoria(formulario({ ...BASE, categoriaId: id }))).toEqual({
      ok: false,
      campos: ["categoriaId"],
    });
  });

  it("a missing category flags the category field", () => {
    expect(lerPedidoCategoria(formulario(BASE))).toEqual({ ok: false, campos: ["categoriaId"] });
  });

  it("a broken base wins over the category: no field is flagged", () => {
    expect(lerPedidoCategoria(formulario({ ...BASE, ocorrenciaId: "x", categoriaId: "x" }))).toEqual({
      ok: false,
      campos: [],
    });
  });

  it("a file as the category is invalid", () => {
    expect(lerPedidoCategoria(formulario({ ...BASE, categoriaId: new File(["x"], "x.txt") }))).toEqual({
      ok: false,
      campos: ["categoriaId"],
    });
  });
});
