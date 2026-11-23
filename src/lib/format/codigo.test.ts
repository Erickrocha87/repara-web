import { describe, expect, it } from "vitest";

import { formatarCodigoRastreio, normalizarCodigoRastreio } from "./codigo";

describe("formatarCodigoRastreio", () => {
  it("shows the canonical code as RPR-XXXX-XXXX", () => {
    expect(formatarCodigoRastreio("7K2MQ9XT")).toBe("RPR-7K2M-Q9XT");
  });

  it.each(["", "7k2mq9xt", "7K2MQ9X", "7K2MQ9XTT", "RPR-7K2M-Q9XT", "7K2MQ9XI"])(
    "does not format %j (not a canonical code)",
    (texto) => {
      expect(formatarCodigoRastreio(texto)).toBeUndefined();
    },
  );
});

describe("normalizarCodigoRastreio", () => {
  it.each([
    ["7K2MQ9XT", "7K2MQ9XT"],
    ["  7k2mq9xt  ", "7K2MQ9XT"],
    ["RPR-7K2M-Q9XT", "7K2MQ9XT"],
    ["rpr 7k2m q9xt", "7K2MQ9XT"],
    ["7K2M-Q9XT", "7K2MQ9XT"],
  ])("accepts %j as %j", (texto, esperado) => {
    expect(normalizarCodigoRastreio(texto)).toBe(esperado);
  });

  it.each([
    "",
    "Rua das Flores",
    "2026/12345",
    "7K2MQ9X",
    "7K2MQ9XTT",
    "7K2MQ9XI",
    "7K2MQ9XL",
    "7K2MQ9XO",
    "7K2MQ9XU",
    "RPR7K2MQ9XT",
  ])("rejects %j", (texto) => {
    expect(normalizarCodigoRastreio(texto)).toBeUndefined();
  });
});
