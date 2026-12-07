import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ enderecoAproximado: vi.fn() }));

vi.mock("@/features/mapa/geocodificacao", () => ({ enderecoAproximado: mocks.enderecoAproximado }));

const { EnderecoDaDemanda } = await import("./EnderecoDaDemanda");

beforeEach(() => {
  mocks.enderecoAproximado.mockReset();
});

describe("EnderecoDaDemanda", () => {
  it("says it is looking, then shows the street and the region below it", async () => {
    let responder: (v: unknown) => void = () => {};
    mocks.enderecoAproximado.mockReturnValue(new Promise((resolve) => (responder = resolve)));
    render(<EnderecoDaDemanda latitude={-29.75} longitude={-50.01} tiles={{ tipo: "osm" }} />);

    expect(screen.getByText("Buscando o endereço aproximado")).toBeTruthy();
    responder({ via: "Rua Sepé", regiao: "Centro, Capão da Canoa" });

    expect(await screen.findByText("Rua Sepé")).toBeTruthy();
    expect(screen.getByText("Centro, Capão da Canoa")).toBeTruthy();
  });

  it("leaves the region out when there is none", async () => {
    mocks.enderecoAproximado.mockResolvedValue({ via: "Rua Sepé", regiao: "" });
    render(<EnderecoDaDemanda latitude={-29.75} longitude={-50.01} tiles={{ tipo: "osm" }} />);

    const rua = await screen.findByText("Rua Sepé");
    expect(rua.nextElementSibling).toBeNull();
  });

  it.each([
    ["no street is near", null],
    ["the lookup failed", undefined],
  ])("says 'Endereço indisponível' when %s", async (_, valor) => {
    mocks.enderecoAproximado.mockResolvedValue(valor);
    render(<EnderecoDaDemanda latitude={-29.75} longitude={-50.01} tiles={{ tipo: "osm" }} />);

    expect(await screen.findByText("Endereço indisponível")).toBeTruthy();
  });
});
