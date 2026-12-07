import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

import { buscarLugares, enderecoAproximado } from "./geocodificacao";

let fetch: MockInstance<typeof globalThis.fetch>;

beforeEach(() => {
  fetch = vi.spyOn(globalThis, "fetch");
});

afterEach(() => {
  vi.restoreAllMocks();
});

function pedido(indice = 0): URL {
  return new URL(String(fetch.mock.calls[indice]![0]));
}

const CENTRO = { lat: -29.746_12, lng: -50.012_34 };

describe("buscarLugares with a MapTiler key (the mobile app's parameters)", () => {
  it("asks with autocomplete, in Portuguese, in Brazil, near the map centre rounded to ~100 m", async () => {
    fetch.mockResolvedValue(Response.json({ features: [] }));

    await buscarLugares("Rua Sepé", { tipo: "maptiler", chave: "k" }, CENTRO);

    const url = pedido();
    expect(url.origin + url.pathname).toBe("https://api.maptiler.com/geocoding/Rua%20Sep%C3%A9.json");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      key: "k",
      language: "pt",
      country: "br",
      limit: "5",
      autocomplete: "true",
      proximity: "-50.012,-29.746",
    });
    expect(fetch.mock.calls[0]![1]).toMatchObject({ referrerPolicy: "origin", credentials: "omit" });
  });

  it("reads name, description and box, falls back to the centre and skips unusable features", async () => {
    fetch.mockResolvedValue(
      Response.json({
        features: [
          {
            text: "Rua Sepé",
            place_name: "Rua Sepé, Centro, Capão da Canoa",
            bbox: [-50.1, -29.8, -50.0, -29.7],
            center: [-50.05, -29.75],
          },
          { text: "Centro", place_name: "Centro, Capão da Canoa", bbox: [1, 2, 1, 2], center: [-50.02, -29.74] },
          { text: "Sem centro", place_name: "Sem centro" },
          { place_name: "", center: [-50, -29] },
        ],
      }),
    );

    expect(await buscarLugares("se", { tipo: "maptiler", chave: "k" })).toEqual([
      { nome: "Rua Sepé", descricao: "Centro, Capão da Canoa", destino: { oeste: -50.1, sul: -29.8, leste: -50.0, norte: -29.7 } },
      { nome: "Centro", descricao: "Capão da Canoa", destino: { lat: -29.74, lng: -50.02 } },
    ]);
    expect(pedido().searchParams.has("proximity")).toBe(false);
  });
});

describe("buscarLugares without a key (Photon)", () => {
  it("asks Photon inside Brazil, near the map centre", async () => {
    fetch.mockResolvedValue(Response.json({ features: [] }));

    await buscarLugares("Rua Sepé", { tipo: "osm" }, CENTRO);

    const url = pedido();
    expect(url.origin + url.pathname).toBe("https://photon.komoot.io/api/");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "Rua Sepé",
      limit: "5",
      bbox: "-74.1,-33.9,-34.7,5.4",
      lat: "-29.746",
      lon: "-50.012",
    });
    expect(fetch.mock.calls[0]![1]).toMatchObject({ referrerPolicy: "origin", credentials: "omit" });
  });

  it("builds name and description from the OpenStreetMap fields and reorders the extent", async () => {
    fetch.mockResolvedValue(
      Response.json({
        features: [
          {
            properties: { name: "Rua Sepé", district: "Centro", city: "Capão da Canoa", state: "Rio Grande do Sul", extent: [-50.1, -29.7, -50.0, -29.8] },
            geometry: { coordinates: [-50.05, -29.75] },
          },
          {
            properties: { street: "Avenida Paraguassú", housenumber: "2895", city: "Capão da Canoa" },
            geometry: { coordinates: [-50.01, -29.74] },
          },
          { properties: { name: "Sem lugar" }, geometry: {} },
        ],
      }),
    );

    expect(await buscarLugares("se", { tipo: "osm" })).toEqual([
      {
        nome: "Rua Sepé",
        descricao: "Centro, Capão da Canoa, Rio Grande do Sul",
        destino: { oeste: -50.1, sul: -29.8, leste: -50.0, norte: -29.7 },
      },
      { nome: "Avenida Paraguassú, 2895", descricao: "Capão da Canoa", destino: { lat: -29.74, lng: -50.01 } },
    ]);
  });
});

describe("buscarLugares limits and failures", () => {
  it("sends nothing for a blank text", async () => {
    expect(await buscarLugares("   ", { tipo: "osm" })).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps at most 5 suggestions and cuts the text at 120 characters", async () => {
    const um = { properties: { name: "Rua" }, geometry: { coordinates: [-50, -29] } };
    fetch.mockResolvedValue(Response.json({ features: Array.from({ length: 8 }, () => um) }));

    expect(await buscarLugares("x".repeat(200), { tipo: "osm" })).toHaveLength(5);
    expect(pedido().searchParams.get("q")).toHaveLength(120);
  });

  it.each([
    ["an error status", () => Promise.resolve(new Response("", { status: 503 }))],
    ["a broken body", () => Promise.resolve(new Response("{", { status: 200 }))],
    ["an answer that is not GeoJSON", () => Promise.resolve(Response.json([]))],
    ["no connection", () => Promise.reject(new TypeError("Failed to fetch"))],
  ])("returns undefined on %s", async (_, resposta) => {
    fetch.mockImplementation(resposta);

    expect(await buscarLugares("Centro", { tipo: "osm" })).toBeUndefined();
    expect(await buscarLugares("Centro", { tipo: "maptiler", chave: "k" })).toBeUndefined();
  });
});

describe("enderecoAproximado", () => {
  it("asks MapTiler for the point and keeps the street, without the house number or the country", async () => {
    fetch.mockResolvedValue(
      Response.json({
        features: [
          { place_type: ["poi"], text: "Padaria", place_name: "Padaria, Rua Sepé" },
          {
            place_type: ["address"],
            text: "Rua Sepé",
            place_name: "Rua Sepé, 1245, Centro, Capão da Canoa, Brasil",
          },
        ],
      }),
    );

    expect(await enderecoAproximado(-29.746_12, -50.012_34, { tipo: "maptiler", chave: "k" })).toEqual({
      via: "Rua Sepé",
      regiao: "Centro, Capão da Canoa",
    });
    const url = pedido();
    expect(url.origin + url.pathname).toBe("https://api.maptiler.com/geocoding/-50.012340,-29.746120.json");
    expect(Object.fromEntries(url.searchParams)).toEqual({ key: "k", language: "pt" });
    expect(fetch.mock.calls[0]![1]).toMatchObject({ referrerPolicy: "origin", credentials: "omit" });
  });

  it("asks Photon without a key and builds street and region", async () => {
    fetch.mockResolvedValue(
      Response.json({
        features: [{ properties: { type: "house", street: "Rua Sepé", housenumber: "1245", district: "Centro", city: "Capão da Canoa" } }],
      }),
    );

    expect(await enderecoAproximado(-29.746_12, -50.012_34, { tipo: "osm" })).toEqual({
      via: "Rua Sepé",
      regiao: "Centro, Capão da Canoa",
    });
    const url = pedido();
    expect(url.origin + url.pathname).toBe("https://photon.komoot.io/reverse");
    expect(Object.fromEntries(url.searchParams)).toEqual({ lat: "-29.746120", lon: "-50.012340", limit: "1" });
  });

  it("takes a street feature's own name", async () => {
    fetch.mockResolvedValue(Response.json({ features: [{ properties: { type: "street", name: "Avenida Paraguassú", city: "Capão da Canoa" } }] }));

    expect(await enderecoAproximado(-29.7, -50.0, { tipo: "osm" })).toEqual({ via: "Avenida Paraguassú", regiao: "Capão da Canoa" });
  });

  it("returns null when no street is near", async () => {
    fetch.mockResolvedValue(Response.json({ features: [{ properties: { type: "city", name: "Capão da Canoa" } }] }));
    expect(await enderecoAproximado(-29.7, -50.0, { tipo: "osm" })).toBeNull();

    fetch.mockResolvedValue(Response.json({ features: [{ place_type: ["municipality"], text: "Capão da Canoa" }] }));
    expect(await enderecoAproximado(-29.7, -50.0, { tipo: "maptiler", chave: "k" })).toBeNull();
  });

  it("returns undefined on a failure or an invalid point, without asking for the latter", async () => {
    fetch.mockResolvedValue(new Response("", { status: 500 }));
    expect(await enderecoAproximado(-29.7, -50.0, { tipo: "osm" })).toBeUndefined();
    fetch.mockClear();

    expect(await enderecoAproximado(Number.NaN, -50.0, { tipo: "osm" })).toBeUndefined();
    expect(await enderecoAproximado(-95, -50.0, { tipo: "osm" })).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });
});
