import { describe, expect, it } from "vitest";

import { hrefDasOcorrencias, lerIdDemanda, lerPaginaOcorrencias, lerTamanhoOcorrencias } from "./parametros";

describe("lerIdDemanda", () => {
  it.each([
    ["1", 1],
    ["42", 42],
    ["999999999999999", 999999999999999],
  ])("accepts %s", (bruto, esperado) => {
    expect(lerIdDemanda(bruto)).toBe(esperado);
  });

  it.each([
    ["empty", ""],
    ["zero", "0"],
    ["a leading zero", "042"],
    ["negative", "-1"],
    ["a plus sign", "+1"],
    ["a decimal", "1.5"],
    ["an exponent", "1e3"],
    ["hex", "0x10"],
    ["text", "abc"],
    ["a path", "1/2"],
    ["whitespace", " 1"],
    ["too long", "1000000000000000"],
    ["a unicode digit", "١"],
  ])("rejects %s", (_nome, bruto) => {
    expect(lerIdDemanda(bruto)).toBeUndefined();
  });
});

describe("lerPaginaOcorrencias", () => {
  it("defaults to 1", () => {
    expect(lerPaginaOcorrencias(undefined)).toBe(1);
  });

  it("reads a page number of up to 4 digits", () => {
    expect(lerPaginaOcorrencias("2")).toBe(2);
    expect(lerPaginaOcorrencias("11")).toBe(11);
    expect(lerPaginaOcorrencias("9999")).toBe(9999);
  });

  it.each(["0", "10000", "-1", "1.5", "abc", "", "01", " 2"])("falls back to 1 for %j", (bruto) => {
    expect(lerPaginaOcorrencias(bruto)).toBe(1);
  });

  it("falls back to 1 for a repeated parameter", () => {
    expect(lerPaginaOcorrencias(["2", "3"])).toBe(1);
  });
});

describe("lerTamanhoOcorrencias", () => {
  it("reads one of the offered sizes", () => {
    expect(lerTamanhoOcorrencias("25")).toBe(25);
    expect(lerTamanhoOcorrencias("50")).toBe(50);
  });

  it.each([undefined, "", "7", "100", "025", "abc"])("falls back to 10 for %j", (bruto) => {
    expect(lerTamanhoOcorrencias(bruto)).toBe(10);
  });

  it("falls back to 10 for a repeated parameter", () => {
    expect(lerTamanhoOcorrencias(["25", "50"])).toBe(10);
  });
});

describe("hrefDasOcorrencias", () => {
  it("leaves out the default size and page 1, and lands on the list", () => {
    expect(hrefDasOcorrencias(7, 1, 10)).toBe("/demandas/7#ocorrencias");
    expect(hrefDasOcorrencias(7, 3, 10)).toBe("/demandas/7?pagina=3#ocorrencias");
    expect(hrefDasOcorrencias(7, 1, 25)).toBe("/demandas/7?tamanho=25#ocorrencias");
    expect(hrefDasOcorrencias(7, 2, 25)).toBe("/demandas/7?tamanho=25&pagina=2#ocorrencias");
  });
});
