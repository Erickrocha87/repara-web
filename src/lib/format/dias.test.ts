import { describe, expect, it } from "vitest";

import { diasEmAberto, rotuloDias } from "./dias";

describe("diasEmAberto", () => {
  it("counts whole calendar days in Sao Paulo time, not 24 h blocks", () => {
    // 23:30 in Sao Paulo (02:30Z next day) to 00:30 the next local day: 1 day, 1 hour apart.
    const criadoEm = "2026-11-10T02:30:00Z"; // 09 Nov 23:30 local
    const agora = new Date("2026-11-10T03:30:00Z"); // 10 Nov 00:30 local
    expect(diasEmAberto(criadoEm, agora)).toBe(1);
  });

  it("is 0 on the same local day, even across the UTC midnight", () => {
    const criadoEm = "2026-11-10T14:00:00Z"; // 11:00 local
    const agora = new Date("2026-11-11T01:30:00Z"); // 22:30 local, same day
    expect(diasEmAberto(criadoEm, agora)).toBe(0);
  });

  it("counts many days", () => {
    expect(diasEmAberto("2026-10-01T15:00:00Z", new Date("2026-11-22T15:00:00Z"))).toBe(52);
  });

  it("never returns a negative number for a future date", () => {
    expect(diasEmAberto("2026-12-01T12:00:00Z", new Date("2026-11-22T12:00:00Z"))).toBe(0);
  });

  it("returns undefined for an invalid date", () => {
    expect(diasEmAberto("nao e data", new Date("2026-11-22T12:00:00Z"))).toBeUndefined();
  });
});

describe("rotuloDias", () => {
  it.each([
    [0, "Hoje"],
    [1, "1 dia"],
    [2, "2 dias"],
    [30, "30 dias"],
  ])("%d -> %s", (dias, esperado) => {
    expect(rotuloDias(dias)).toBe(esperado);
  });
});
