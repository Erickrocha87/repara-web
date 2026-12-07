import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Notificacoes } from "@/ui/Notificacoes";

import { CoordenadasDaDemanda, textoDasCoordenadas } from "./CoordenadasDaDemanda";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("CoordenadasDaDemanda", () => {
  it("writes latitude first, with 5 decimals", () => {
    expect(textoDasCoordenadas(-29.746_123, -50.012_345)).toBe("-29.74612, -50.01235");
  });

  it("copies the coordinates and says so in a green toast", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Notificacoes />
        <CoordenadasDaDemanda latitude={-29.746_123} longitude={-50.012_345} />
      </>,
    );

    await user.click(screen.getByRole("button", { name: "Copiar as coordenadas" }));

    expect(await navigator.clipboard.readText()).toBe("-29.74612, -50.01235");
    const titulo = await screen.findByText("Coordenadas copiadas");
    expect(titulo.closest("[data-sonner-toast]")?.className).toContain("bg-brand");
  });

  it("gives the coordinates in a red toast when the browser refuses to copy", async () => {
    const user = userEvent.setup();
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("negado"));
    Object.defineProperty(document, "execCommand", { value: () => false, configurable: true });
    render(
      <>
        <Notificacoes />
        <CoordenadasDaDemanda latitude={-29.746_123} longitude={-50.012_345} />
      </>,
    );

    await user.click(screen.getByRole("button", { name: "Copiar as coordenadas" }));

    expect(await screen.findByText("As coordenadas são -29.74612, -50.01235.")).toBeTruthy();
  });
});
