import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FilaDemandas } from "./FilaDemandas";

const mocks = vi.hoisted(() => ({ sessaoOuTela: vi.fn() }));

vi.mock("@/features/shell/sessao-ou-tela", () => ({ sessaoOuTela: mocks.sessaoOuTela }));

beforeEach(() => {
  mocks.sessaoOuTela.mockReset();
});

describe("FilaDemandas", () => {
  it("checks the session and renders the page heading", async () => {
    mocks.sessaoOuTela.mockResolvedValue({ ok: true, sessao: {} });

    render(await FilaDemandas());

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Fila de demandas");
    expect(mocks.sessaoOuTela).toHaveBeenCalledTimes(1);
  });

  it("renders the failure screen and no heading when the session check fails", async () => {
    mocks.sessaoOuTela.mockResolvedValue({
      ok: false,
      tela: <p role="alert">falha de sessao</p>,
    });

    render(await FilaDemandas());

    expect(screen.getByRole("alert").textContent).toBe("falha de sessao");
    expect(screen.queryByText("Fila de demandas")).toBeNull();
  });

  it("does not swallow a redirect thrown by the DAL", async () => {
    mocks.sessaoOuTela.mockRejectedValue(new Error("NEXT_REDIRECT"));

    await expect(FilaDemandas()).rejects.toThrow("NEXT_REDIRECT");
  });
});
