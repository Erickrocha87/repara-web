import { describe, expect, it } from "vitest";

import { contemCodigoRastreio, formatarCodigoRastreio, normalizarCodigoRastreio } from "./codigo";

describe("contemCodigoRastreio", () => {
  it.each([
    "RPR7K2MQ9XT",
    "rpr7k2mq9xt",
    "RPR–7K2M–Q9XT",
    "RPR—7K2M Q9XT",
    "RPR−7K2M‐Q9XT",
    "RPR_7K2M_Q9XT",
    "RPR - 7K2M - Q9XT",
    "7K2M–Q9XT",
    "RPR 7K 2M Q9 XT",
    "meu código é rpr-7k2m-q9xt, obrigado",
    "protocolo RPR7K2MQ9XT.",
    "veja\tRPR-7K2M-Q9XT\nobrigado",
    "(RPR-7K2M-Q9XT)",
    "códigoRPR-7K2M-Q9XT",
    "ver RPR-7K​2M-Q9XT hoje",
    "ＲＰＲ－7K2M－Q9XT",
    // Decision A-15.
    "RPR.7K3M.9QX2",
    "RPR: 7K3M-9QX2",
    "7K3M.9QX2",
    "7K3M/9QX2",
    "7K3M:9QX2",
    "7K3M·9QX2",
    "RPR/7K3M/9QX2",
    "RPR·7K3M·9QX2",
    "RPR#7K3M9QX2",
    "RPR-7K3M-9QX23",
    "RPR.ABCD.EFGH",
    "RPR 2026/0001 ou RPR: 7K3M-9QX2",
    "codigo 7K3M9QX2",
    "código: 7k3m9qx2.",
    "pedido 7K2MQ9XT",
    "(7K3M9QX2) hoje",
  ])("finds the code in %j", (texto) => {
    expect(contemCodigoRastreio(texto)).toBe(true);
  });

  it.each([
    "",
    "Rua das Flores",
    "2026/12345",
    "2026/0001-RPR",
    "PROT-2026-000123",
    "123456789",
    "RPR",
    "RPR-2026",
    "RPR 2026/0001",
    "RPR-2026-000123",
    "RPR sem data certa",
    "protocolo 2026-0001 da rua",
    "2026/0001",
    "123/2026",
    "SEMOP-2026-0042",
    "2026.0001",
    "1234.5678",
    "RPR/2026/0001",
    "000123",
    "42",
    "1234567",
    "20260001234",
    "protocolo 20260001 aberto",
    "buraco na calçada",
    "iluminação pública",
    "Avenida Brasil, 1500",
    "Rua 7, quadra 12: lote 3",
    "7K3M9QX23",
  ])("leaves the ordinary search %j alone", (texto) => {
    expect(contemCodigoRastreio(texto)).toBe(false);
  });

  // No timing assertion: a catastrophic pattern would never finish within the test timeout.
  it.each([
    `RPR${".".repeat(100_000)}`,
    `RPR${" -./:·".repeat(20_000)}x`,
    "RPR".repeat(30_000),
    `RPR-7K3M${"-".repeat(100_000)}`,
    "A".repeat(100_000),
    "ABCD.".repeat(20_000),
  ])("answers for a long hostile input (case %#)", (texto) => {
    expect(contemCodigoRastreio(texto)).toBe(false);
  });
});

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
