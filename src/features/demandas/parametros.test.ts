import { describe, expect, it } from "vitest";

import {
  hrefDaFila,
  lerParametrosFila,
  paraFiltro,
  parametrosDeFormulario,
  temFiltros,
  TAMANHO_PAGINA,
  type ParametrosFila,
} from "./parametros";

const COM_BAIRRO = { suportaBairro: true, categoriaIds: [1, 2, 3] };

describe("lerParametrosFila", () => {
  it("uses the defaults when nothing is given", () => {
    expect(lerParametrosFila({}, COM_BAIRRO)).toEqual({ aba: "abertas", pagina: 1 });
  });

  it("reads a valid state", () => {
    const lido = lerParametrosFila(
      { aba: "encerradas", situacao: "RESOLVIDA", categoria: "2", bairro: " Centro ", q: " rua a ", pagina: "3" },
      COM_BAIRRO,
    );

    expect(lido).toEqual({
      aba: "encerradas",
      situacao: "RESOLVIDA",
      categoria: 2,
      bairro: "Centro",
      q: "rua a",
      pagina: 3,
    });
  });

  it.each(["", "ABERTAS", "x", "constructor", "__proto__"])("an invalid aba %j falls back to abertas", (aba) => {
    expect(lerParametrosFila({ aba }, COM_BAIRRO).aba).toBe("abertas");
  });

  it("drops a situacao that belongs to the other tab", () => {
    expect(lerParametrosFila({ aba: "abertas", situacao: "RESOLVIDA" }, COM_BAIRRO).situacao).toBeUndefined();
    expect(lerParametrosFila({ aba: "encerradas", situacao: "ABERTA" }, COM_BAIRRO).situacao).toBeUndefined();
  });

  it("drops an unknown situacao", () => {
    expect(lerParametrosFila({ situacao: "<script>" }, COM_BAIRRO).situacao).toBeUndefined();
  });

  it.each(["0", "-1", "1.5", "abc", "99999999999", "1e3", " 2"])(
    "an invalid categoria %j falls back to none",
    (categoria) => {
      expect(lerParametrosFila({ categoria }, COM_BAIRRO).categoria).toBeUndefined();
    },
  );

  it("drops a categoria the repository does not list, but only when the list is known", () => {
    expect(lerParametrosFila({ categoria: "9" }, COM_BAIRRO).categoria).toBeUndefined();
    expect(lerParametrosFila({ categoria: "9" }, { suportaBairro: true }).categoria).toBe(9);
  });

  it.each(["0", "-2", "x", "1.0", "9999999"])("an invalid pagina %j falls back to 1", (pagina) => {
    expect(lerParametrosFila({ pagina }, COM_BAIRRO).pagina).toBe(1);
  });

  it("ignores the bairro when the repository does not support it", () => {
    expect(lerParametrosFila({ bairro: "Centro" }, { suportaBairro: false }).bairro).toBeUndefined();
  });

  it("treats repeated keys (arrays) as invalid", () => {
    const lido = lerParametrosFila(
      { aba: ["encerradas", "abertas"], q: ["a", "b"], pagina: ["2"] },
      COM_BAIRRO,
    );

    expect(lido).toEqual({ aba: "abertas", pagina: 1 });
  });

  it("strips control characters, trims and caps the free text", () => {
    const lido = lerParametrosFila({ q: `  a\u0000b\nc${"x".repeat(500)}` }, COM_BAIRRO);

    expect(lido.q?.startsWith("abc")).toBe(true);
    expect(lido.q?.length).toBeLessThanOrEqual(100);
    expect(lerParametrosFila({ q: " \n\t " }, COM_BAIRRO).q).toBeUndefined();
  });

  it.each(["7K2MQ9XT", " rpr-7k2m-q9xt ", "RPR 7K2MQ9XT", "7k2m q9xt"])(
    "ignores a q that normalizes to a tracking code (%j): it must not sit in the URL",
    (q) => {
      expect(lerParametrosFila({ q, categoria: "2" }, COM_BAIRRO)).toEqual({
        aba: "abertas",
        categoria: 2,
        pagina: 1,
      });
    },
  );

  it("keeps a code-shaped q only with literal=1 (the action's fallback), remembering the flag", () => {
    expect(lerParametrosFila({ q: "STAMP123", literal: "1" }, COM_BAIRRO)).toEqual({
      aba: "abertas",
      q: "STAMP123",
      textoLivre: true,
      pagina: 1,
    });
    expect(lerParametrosFila({ q: "STAMP123", literal: "yes" }, COM_BAIRRO).q).toBeUndefined();
  });

  it("literal=1 alone does nothing and does not mark a normal text", () => {
    expect(lerParametrosFila({ literal: "1" }, COM_BAIRRO)).toEqual({ aba: "abertas", pagina: 1 });
    expect(lerParametrosFila({ q: "rua a", literal: "1" }, COM_BAIRRO)).toEqual({
      aba: "abertas",
      q: "rua a",
      pagina: 1,
    });
  });

  it("aceitarCodigo (the search action only) keeps the typed code", () => {
    expect(lerParametrosFila({ q: "7K2MQ9XT" }, { ...COM_BAIRRO, aceitarCodigo: true }).q).toBe("7K2MQ9XT");
  });

  it("keeps markup as plain text (it is escaped on render, never interpreted here)", () => {
    expect(lerParametrosFila({ q: "<img src=x onerror=alert(1)>" }, COM_BAIRRO).q).toBe(
      "<img src=x onerror=alert(1)>",
    );
  });
});

describe("hrefDaFila", () => {
  const base: ParametrosFila = { aba: "abertas", pagina: 1 };

  it("leaves defaults out", () => {
    expect(hrefDaFila(base)).toBe("/demandas");
  });

  it("encodes values and never leaks them raw", () => {
    const href = hrefDaFila({ ...base, q: "a&b=c #x", bairro: "São José" });

    expect(href).toBe("/demandas?bairro=S%C3%A3o+Jos%C3%A9&q=a%26b%3Dc+%23x");
  });

  it("carries literal=1 only together with q", () => {
    expect(hrefDaFila({ ...base, q: "STAMP123", textoLivre: true })).toBe("/demandas?q=STAMP123&literal=1");
    expect(hrefDaFila({ ...base, q: "STAMP123", textoLivre: true }, { q: undefined })).toBe("/demandas");
  });

  it("applies overrides and lets undefined clear a value", () => {
    const atuais: ParametrosFila = { aba: "encerradas", situacao: "RESOLVIDA", categoria: 2, pagina: 4 };

    expect(hrefDaFila(atuais, { pagina: 5 })).toBe(
      "/demandas?aba=encerradas&situacao=RESOLVIDA&categoria=2&pagina=5",
    );
    expect(hrefDaFila(atuais, { aba: "abertas", situacao: undefined, pagina: 1 })).toBe(
      "/demandas?categoria=2",
    );
  });
});

describe("temFiltros", () => {
  it("is false for the tab and the page alone", () => {
    expect(temFiltros({ aba: "encerradas", pagina: 3 })).toBe(false);
  });

  it.each([{ situacao: "ABERTA" as const }, { categoria: 1 }, { bairro: "x" }, { q: "x" }])(
    "is true with %j",
    (extra) => {
      expect(temFiltros({ aba: "abertas", pagina: 1, ...extra })).toBe(true);
    },
  );
});

describe("paraFiltro", () => {
  it("maps to the repository filter with the page size and no empty keys", () => {
    expect(paraFiltro({ aba: "abertas", pagina: 2 })).toEqual({
      aba: "abertas",
      pagina: 2,
      tamanho: TAMANHO_PAGINA,
    });
    expect(paraFiltro({ aba: "encerradas", situacao: "REJEITADA", categoria: 3, bairro: "B", q: "q", pagina: 1 })).toEqual({
      aba: "encerradas",
      status: "REJEITADA",
      categoriaId: 3,
      bairro: "B",
      q: "q",
      pagina: 1,
      tamanho: TAMANHO_PAGINA,
    });
  });
});

describe("parametrosDeFormulario", () => {
  it("keeps the first string value of each key and ignores files", () => {
    const dados = new FormData();
    dados.append("q", "um");
    dados.append("q", "dois");
    dados.append("arquivo", new Blob(["x"]), "a.txt");

    expect(parametrosDeFormulario(dados)).toEqual({ q: "um" });
  });
});
