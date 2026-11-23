import { describe, expect, it } from "vitest";

import { formatarDataHora, formatarDiaMes } from "./datas";

describe("formatarDiaMes", () => {
  it("writes day and short month without the trailing dot", () => {
    expect(formatarDiaMes("2026-11-01T15:00:00Z")).toBe("1 nov");
    expect(formatarDiaMes("2026-03-09T15:00:00Z")).toBe("9 mar");
  });

  it("uses the São Paulo calendar day, not UTC", () => {
    // 02:30Z is still the previous evening in São Paulo (UTC-3).
    expect(formatarDiaMes("2026-11-02T02:30:00Z")).toBe("1 nov");
  });

  it("is undefined for an invalid date", () => {
    expect(formatarDiaMes("ontem")).toBeUndefined();
  });
});

describe("formatarDataHora", () => {
  it("writes dd/mm/yyyy hh:mm in São Paulo time", () => {
    expect(formatarDataHora("2026-11-01T15:05:00Z")).toBe("01/11/2026 12:05");
  });

  it("shows midnight as 00:xx, not 24:xx", () => {
    expect(formatarDataHora("2026-11-01T03:07:00Z")).toBe("01/11/2026 00:07");
  });

  it("is undefined for an invalid date", () => {
    expect(formatarDataHora("")).toBeUndefined();
  });
});
