import { describe, expect, it } from "vitest";

import { agrupar, contarPorCategoria, fatiasConicas } from "./agrupamento";

describe("agrupar", () => {
  it("joins points within the radius of the first one and keeps the input order", () => {
    const grupos = agrupar(
      [
        { item: "a", x: 0, y: 0 },
        { item: "b", x: 30, y: 0 },
        { item: "c", x: 200, y: 0 },
        { item: "d", x: 10, y: 40 },
      ],
      48,
    );

    expect(grupos.map((g) => g.itens)).toStrictEqual([["a", "b", "d"], ["c"]]);
    expect(grupos[0]?.x).toBeCloseTo(40 / 3);
    expect(grupos[1]).toStrictEqual({ itens: ["c"], x: 200, y: 0 });
  });

  it("keeps every point alone with a zero radius unless they coincide", () => {
    const grupos = agrupar(
      [
        { item: 1, x: 5, y: 5 },
        { item: 2, x: 5, y: 5 },
        { item: 3, x: 6, y: 5 },
      ],
      0,
    );
    expect(grupos.map((g) => g.itens)).toStrictEqual([[1, 2], [3]]);
  });

  it("returns no group for no point", () => {
    expect(agrupar([], 48)).toStrictEqual([]);
  });
});

describe("fatiasConicas", () => {
  const cor = (codigo: string) => (codigo === "A" ? "#111" : "#222");

  it("is a plain colour for a single category", () => {
    expect(fatiasConicas([{ codigo: "A", quantidade: 3 }], cor)).toBe("#111");
  });

  it("splits the circle by share with white gaps", () => {
    expect(
      fatiasConicas(
        [
          { codigo: "A", quantidade: 1 },
          { codigo: "B", quantidade: 1 },
        ],
        cor,
      ),
    ).toBe(
      "conic-gradient(#111 0.0deg 178.0deg, #FFFFFF 178.0deg 180.0deg, #222 180.0deg 358.0deg, #FFFFFF 358.0deg 360.0deg)",
    );
  });
});

describe("contarPorCategoria", () => {
  it("counts in first-seen order", () => {
    expect(contarPorCategoria(["B", "A", "B"], (x) => x)).toStrictEqual([
      { codigo: "B", quantidade: 2 },
      { codigo: "A", quantidade: 1 },
    ]);
  });
});
