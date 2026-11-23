import { describe, expect, it } from "vitest";

import { normalizarCodigoRastreio } from "./codigo";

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
