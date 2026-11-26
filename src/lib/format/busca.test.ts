// @vitest-environment node
import { describe, expect, it } from "vitest";

import { limparTextoDeBusca, MAX_PONTOS_BUSCA } from "./busca";

describe("limparTextoDeBusca", () => {
  it("keeps normal text, trimmed, with the characters the backend binds as text", () => {
    expect(limparTextoDeBusca("  2026/123  ")).toBe("2026/123");
    expect(limparTextoDeBusca("' OR 1=1 -- % _ a&b=c ../x")).toBe("' OR 1=1 -- % _ a&b=c ../x");
  });

  it.each([
    ["control", "\u0000"],
    ["line break", "\n"],
    ["tab", "\t"],
    ["DEL", "\u007f"],
    ["C1 control", "\u0085"],
    ["zero-width space", "​"],
    ["bidirectional override", "‮"],
    ["byte order mark", "﻿"],
    ["line separator", " "],
    ["paragraph separator", " "],
    ["private use", ""],
    ["supplementary private use", "\u{f0000}"],
    ["unassigned", "͸"],
    ["noncharacter", "￿"],
    ["lone high surrogate", "\ud800"],
    ["lone low surrogate", "\udc00"],
  ])("drops a %s", (_nome, recusado) => {
    expect(limparTextoDeBusca(`ab${recusado}cd`)).toBe("abcd");
    expect(limparTextoDeBusca(recusado)).toBeUndefined();
  });

  it("keeps a paired surrogate (a supplementary character)", () => {
    expect(limparTextoDeBusca("a\u{1f600}b")).toBe("a\u{1f600}b");
  });

  it("normalizes to NFC, also across a removed invisible character", () => {
    expect(limparTextoDeBusca("José")).toBe("José");
    expect(limparTextoDeBusca("Jose​́")).toBe("José");
  });

  it("keeps at most 3 combining marks in a row", () => {
    // "x" has no precomposed form, so NFC leaves the marks as they are.
    expect(limparTextoDeBusca(`x${"́".repeat(3)}y`)).toBe(`x${"́".repeat(3)}y`);
    expect(limparTextoDeBusca(`x${"́".repeat(9)}y`)).toBe(`x${"́".repeat(3)}y`);
  });

  it("cuts at 100 code points, not UTF-16 units, never splitting a pair", () => {
    const emoji = "\u{1f600}";

    expect(limparTextoDeBusca(emoji.repeat(MAX_PONTOS_BUSCA))).toBe(emoji.repeat(100));
    expect(limparTextoDeBusca(emoji.repeat(101))).toBe(emoji.repeat(100));
    expect(limparTextoDeBusca("a".repeat(101))).toBe("a".repeat(100));
  });

  it("trims again after cutting and is idempotent", () => {
    const longo = `${"a".repeat(99)} b`;
    const limpo = limparTextoDeBusca(longo);

    expect(limpo).toBe("a".repeat(99));
    expect(limparTextoDeBusca(limpo ?? "")).toBe(limpo);
  });

  it("blank is off", () => {
    expect(limparTextoDeBusca("")).toBeUndefined();
    expect(limparTextoDeBusca("   ")).toBeUndefined();
  });
});
