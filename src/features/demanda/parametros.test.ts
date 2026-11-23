import { describe, expect, it } from "vitest";

import { lerIdDemanda, lerPaginasVisiveis } from "./parametros";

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

describe("lerPaginasVisiveis", () => {
  it("defaults to 1", () => {
    expect(lerPaginasVisiveis(undefined)).toBe(1);
  });

  it("reads a valid number up to the cap", () => {
    expect(lerPaginasVisiveis("2")).toBe(2);
    expect(lerPaginasVisiveis("10")).toBe(10);
  });

  it.each(["0", "11", "-1", "1.5", "abc", "", "01", "100"])("falls back to 1 for %j", (bruto) => {
    expect(lerPaginasVisiveis(bruto)).toBe(1);
  });

  it("falls back to 1 for a repeated parameter", () => {
    expect(lerPaginasVisiveis(["2", "3"])).toBe(1);
  });
});
