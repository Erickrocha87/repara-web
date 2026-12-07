import { describe, expect, it } from "vitest";

import {
  hrefDaFila,
  lerParametrosFila,
  paraFiltro,
  parametrosDeFormulario,
  temCodigoNaUrl,
  temFiltros,
  TAMANHO_PAGINA,
  tamanhoDaPagina,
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

  it("accepts the last page within the offset limit and falls back to 1 past it", () => {
    // Default size 10: offset 10 000 is page 1001.
    expect(lerParametrosFila({ pagina: "1001" }, COM_BAIRRO).pagina).toBe(1001);
    expect(lerParametrosFila({ pagina: "1002" }, COM_BAIRRO).pagina).toBe(1);
    // The limit follows the chosen size.
    expect(lerParametrosFila({ pagina: "201", tamanho: "50" }, COM_BAIRRO).pagina).toBe(201);
    expect(lerParametrosFila({ pagina: "202", tamanho: "50" }, COM_BAIRRO).pagina).toBe(1);
  });

  it("defaults to 10 per page", () => {
    expect(TAMANHO_PAGINA).toBe(10);
    expect(tamanhoDaPagina(lerParametrosFila({}, COM_BAIRRO))).toBe(10);
  });

  it.each(["25", "50", "100"])("reads the offered page size %s", (tamanho) => {
    const lido = lerParametrosFila({ tamanho }, COM_BAIRRO);

    expect(lido.tamanho).toBe(Number(tamanho));
    expect(tamanhoDaPagina(lido)).toBe(Number(tamanho));
  });

  it.each(["10", "0", "7", "101", "1000", "-10", "abc", "25.0", " 25"])(
    "leaves out the default or a size not offered (%j)",
    (tamanho) => {
      expect(lerParametrosFila({ tamanho }, COM_BAIRRO).tamanho).toBeUndefined();
    },
  );

  it("ignores a repeated tamanho", () => {
    expect(lerParametrosFila({ tamanho: ["25", "50"] }, COM_BAIRRO).tamanho).toBeUndefined();
  });

  it("cleans q with the backend rules: refused characters out, 100 code points", () => {
    expect(lerParametrosFila({ q: "ab​‮cd " }, COM_BAIRRO).q).toBe("abcd");
    expect(lerParametrosFila({ q: "\u{1f600}".repeat(101) }, COM_BAIRRO).q).toBe("\u{1f600}".repeat(100));
  });

  it("an invisible character does not smuggle a tracking code into the URL", () => {
    expect(lerParametrosFila({ q: "7K2M​Q9XT" }, COM_BAIRRO).q).toBeUndefined();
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

  it.each(["STAMP123", "7K2MQ9XT", "RPR-7K2M-Q9XT"])(
    "literal=1 is no escape hatch: a code-shaped q (%j) yields no q (A-14)",
    (q) => {
      expect(lerParametrosFila({ q, literal: "1" }, COM_BAIRRO)).toEqual({ aba: "abertas", pagina: 1 });
    },
  );

  it("an unknown literal parameter is ignored", () => {
    expect(lerParametrosFila({ q: "rua a", literal: "1" }, COM_BAIRRO)).toEqual({
      aba: "abertas",
      q: "rua a",
      pagina: 1,
    });
  });

  it.each([
    "RPR7K2MQ9XT",
    "RPR—7K2M—Q9XT",
    "7K2M–Q9XT",
    "o código é RPR-7K2M-Q9XT, obrigado",
    "veja\tRPR-7K2M-Q9XT",
    `${"a ".repeat(46)}RPR-7K2M-Q9XT`,
  ])("drops a q carrying a tracking code in another form (%j)", (q) => {
    expect(lerParametrosFila({ q }, COM_BAIRRO).q).toBeUndefined();
  });

  it.each([
    "2026/0001",
    "2026/12345",
    "123/2026",
    "SEMOP-2026-0042",
    "RPR-2026-000123",
    "PROT-2026-000123",
    "RPR 2026/0001",
    "000123",
    "buraco na calçada",
  ])("keeps the ordinary search %j", (q) => {
    expect(lerParametrosFila({ q }, COM_BAIRRO).q).toBe(q);
    expect(temCodigoNaUrl({ q })).toBe(false);
  });

  it.each(["7K3M9QX2", "RPR.7K3M.9QX2", "codigo 7K3M9QX2"])(
    "drops a bairro carrying a code (%j), also for the search action",
    (bairro) => {
      expect(lerParametrosFila({ bairro }, COM_BAIRRO).bairro).toBeUndefined();
      expect(
        lerParametrosFila({ bairro }, { ...COM_BAIRRO, aceitarCodigo: true }).bairro,
      ).toBeUndefined();
    },
  );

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

  it("never writes literal, even if an extra property asks for it (A-14)", () => {
    const forjado = { ...base, q: "rua", literal: "1", textoLivre: true } as ParametrosFila;

    expect(hrefDaFila(forjado)).toBe("/demandas?q=rua");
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

  it("keeps a chosen page size and leaves the default out", () => {
    expect(hrefDaFila({ ...base, tamanho: 25 }, { pagina: 2 })).toBe("/demandas?pagina=2&tamanho=25");
    expect(hrefDaFila({ ...base, tamanho: 10 })).toBe("/demandas");
  });
});

describe("temCodigoNaUrl", () => {
  it.each([
    { q: "RPR-7K3M-9QX2" },
    { bairro: "7K3M/9QX2" },
    { q: ["rua", "7K3M9QX2"] },
    { q: `${"a ".repeat(60)}RPR-7K3M-9QX2` },
    // The cut leaves a code-shaped word behind: dropped, so also removed from the address.
    { q: `${"-".repeat(92)}7K3M9QX2ZZ` },
  ])("finds the code in %j, and the clean address has none (no loop)", (bruto) => {
    expect(temCodigoNaUrl(bruto)).toBe(true);

    const destino = hrefDaFila(lerParametrosFila(bruto, COM_BAIRRO));
    const consulta = Object.fromEntries(new URL(destino, "http://painel.test").searchParams);

    expect(temCodigoNaUrl(consulta)).toBe(false);
  });

  it("is false without q and bairro", () => {
    expect(temCodigoNaUrl({})).toBe(false);
    expect(temCodigoNaUrl({ q: "", bairro: "Centro" })).toBe(false);
  });
});

describe("temFiltros", () => {
  it("is false for the tab, the page and its size alone", () => {
    expect(temFiltros({ aba: "encerradas", pagina: 3 })).toBe(false);
    expect(temFiltros({ aba: "abertas", pagina: 1, tamanho: 50 })).toBe(false);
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

  it("asks the repository for the chosen page size", () => {
    expect(paraFiltro({ aba: "abertas", pagina: 3, tamanho: 25 })).toEqual({
      aba: "abertas",
      pagina: 3,
      tamanho: 25,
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
