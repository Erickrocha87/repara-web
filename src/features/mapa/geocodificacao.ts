import type { FonteDeTiles } from "./tipos";

/** Where the map goes after an address search: a box to fit, or a point. */
export type DestinoDaBusca = { oeste: number; sul: number; leste: number; norte: number } | { lat: number; lng: number };

/** One suggestion of the address search: "Rua Sepé" over "Centro, Capão da Canoa - RS". */
export type LugarEncontrado = { nome: string; descricao: string; destino: DestinoDaBusca };

/** Suggestions asked and shown (the mobile app's `kGeocodingLimite`). */
export const LIMITE_SUGESTOES = 5;
/** Characters before suggestions are asked (the app's `kBuscaMinimoDeCaracteres`). */
export const MINIMO_DE_CARACTERES = 3;
/** Pause in typing before suggestions are asked (the app's `kBuscaDebounce`). */
export const ESPERA_AO_DIGITAR_MS = 450;
/** Typed text sent at most (the app cuts at 200; the field stops at 120). */
const TEXTO_MAXIMO = 120;
/** Decimals of the map centre sent as proximity: about 100 m, the neighbourhood is enough. */
const CASAS_DA_PROXIMIDADE = 3;
/** Brazil, as the keyless geocoder's search box (west, south, east, north). */
const CAIXA_DO_BRASIL = "-74.1,-33.9,-34.7,5.4";

function numero(valor: unknown): number | undefined {
  const n = typeof valor === "string" ? Number(valor) : valor;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.trim() : "";
}

function caixaOuPonto(
  caixa: readonly (number | undefined)[] | undefined,
  ponto: { lat: number | undefined; lng: number | undefined },
): DestinoDaBusca | undefined {
  if (caixa !== undefined) {
    const [oeste, sul, leste, norte] = caixa;
    if (
      oeste !== undefined &&
      sul !== undefined &&
      leste !== undefined &&
      norte !== undefined &&
      oeste < leste &&
      sul < norte
    ) {
      return { oeste, sul, leste, norte };
    }
  }
  const { lat, lng } = ponto;
  if (lat === undefined || lng === undefined || Math.abs(lat) > 90 || Math.abs(lng) > 180) return undefined;
  return { lat, lng };
}

/** Features of a GeoJSON answer, or `undefined` when the answer is not one. */
function features(json: unknown): unknown[] | undefined {
  const lista = (json as { features?: unknown } | null)?.features;
  return Array.isArray(lista) ? lista : undefined;
}

/** "Rua Sepé, Centro, Capão da Canoa" minus the name in front: "Centro, Capão da Canoa". */
function semONome(descricao: string, nome: string): string {
  return descricao.startsWith(nome) ? descricao.slice(nome.length).replace(/^[\s,]+/, "") : descricao;
}

/**
 * MapTiler geocoding with autocomplete: the same service and parameters as the mobile app
 * (`maptiler_geocoding_source.dart`, ADR-006 of `../repara`).
 */
async function noMapTiler(
  consulta: string,
  chave: string,
  proximidade: { lat: number; lng: number } | undefined,
): Promise<LugarEncontrado[] | undefined> {
  const url = new URL(`https://api.maptiler.com/geocoding/${encodeURIComponent(consulta)}.json`);
  url.searchParams.set("key", chave);
  url.searchParams.set("language", "pt");
  url.searchParams.set("country", "br");
  url.searchParams.set("limit", String(LIMITE_SUGESTOES));
  url.searchParams.set("autocomplete", "true");
  if (proximidade !== undefined) {
    url.searchParams.set(
      "proximity",
      `${proximidade.lng.toFixed(CASAS_DA_PROXIMIDADE)},${proximidade.lat.toFixed(CASAS_DA_PROXIMIDADE)}`,
    );
  }
  const resposta = await fetch(url, { referrerPolicy: "origin", credentials: "omit" });
  if (!resposta.ok) return undefined;
  const lista = features(await resposta.json());
  if (lista === undefined) return undefined;
  return lista.flatMap((bruto) => {
    const f = bruto as { text?: unknown; place_name?: unknown; bbox?: unknown; center?: unknown } | null;
    const nomeCompleto = texto(f?.place_name);
    const nome = texto(f?.text) || nomeCompleto;
    const centro = Array.isArray(f?.center) ? f.center : [];
    const caixa = Array.isArray(f?.bbox) && f.bbox.length === 4 ? f.bbox.map(numero) : undefined;
    const destino = caixaOuPonto(caixa, { lng: numero(centro[0]), lat: numero(centro[1]) });
    return nome === "" || destino === undefined ? [] : [{ nome, descricao: semONome(nomeCompleto, nome), destino }];
  });
}

/**
 * Photon (photon.komoot.io), OpenStreetMap data without a key: the counterpart of the OpenStreetMap
 * demo tiles, for development (ADR-014). Unlike Nominatim, it is made for search-as-you-type.
 */
async function noPhoton(
  consulta: string,
  proximidade: { lat: number; lng: number } | undefined,
): Promise<LugarEncontrado[] | undefined> {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", consulta);
  url.searchParams.set("limit", String(LIMITE_SUGESTOES));
  url.searchParams.set("bbox", CAIXA_DO_BRASIL);
  if (proximidade !== undefined) {
    url.searchParams.set("lat", proximidade.lat.toFixed(CASAS_DA_PROXIMIDADE));
    url.searchParams.set("lon", proximidade.lng.toFixed(CASAS_DA_PROXIMIDADE));
  }
  const resposta = await fetch(url, { referrerPolicy: "origin", credentials: "omit" });
  if (!resposta.ok) return undefined;
  const lista = features(await resposta.json());
  if (lista === undefined) return undefined;
  return lista.flatMap((bruto) => {
    const f = bruto as { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown } } | null;
    const p = f?.properties ?? {};
    const rua = [texto(p.street), texto(p.housenumber)].filter(Boolean).join(", ");
    const nome = texto(p.name) || rua;
    const partes = [rua === nome ? "" : rua, texto(p.district), texto(p.city), texto(p.state)].filter(
      (parte, indice, todas) => parte !== "" && parte !== nome && todas.indexOf(parte) === indice,
    );
    const coordenadas = Array.isArray(f?.geometry?.coordinates) ? f.geometry.coordinates : [];
    // Photon's extent is [oeste, norte, leste, sul].
    const extensao = Array.isArray(p.extent) && p.extent.length === 4 ? p.extent.map(numero) : undefined;
    const destino = caixaOuPonto(
      extensao === undefined ? undefined : [extensao[0], extensao[3], extensao[2], extensao[1]],
      { lng: numero(coordenadas[0]), lat: numero(coordenadas[1]) },
    );
    return nome === "" || destino === undefined ? [] : [{ nome, descricao: partes.join(", "), destino }];
  });
}

/**
 * Address suggestions for the typed text, from the browser: MapTiler with the panel's key,
 * otherwise Photon. Only the typed text, the language, the country and the map centre (rounded to
 * about 100 m) go out; nothing about a demanda. `undefined` when the request failed.
 */
export async function buscarLugares(
  consulta: string,
  tiles: FonteDeTiles,
  proximidade?: { lat: number; lng: number },
): Promise<LugarEncontrado[] | undefined> {
  const cortado = consulta.trim().slice(0, TEXTO_MAXIMO);
  if (cortado === "") return [];
  try {
    const lugares =
      tiles.tipo === "maptiler"
        ? await noMapTiler(cortado, tiles.chave, proximidade)
        : await noPhoton(cortado, proximidade);
    return lugares?.slice(0, LIMITE_SUGESTOES);
  } catch {
    return undefined;
  }
}

/** Approximate address of a point: "Rua Sepé" over "Centro, Capão da Canoa". */
export type EnderecoAproximado = { via: string; regiao: string };

/** Country and state names add nothing to a city's staff: they are dropped from the region. */
const SEM_PAIS = /,\s*(Brasil|Brazil)$/;

/**
 * MapTiler reverse geocoding (same service as the search). The most specific feature that names a
 * street wins; its house number is left out (`text` is the street only).
 */
async function enderecoNoMapTiler(lat: number, lng: number, chave: string): Promise<EnderecoAproximado | null | undefined> {
  const url = new URL(`https://api.maptiler.com/geocoding/${lng.toFixed(6)},${lat.toFixed(6)}.json`);
  url.searchParams.set("key", chave);
  url.searchParams.set("language", "pt");
  const resposta = await fetch(url, { referrerPolicy: "origin", credentials: "omit" });
  if (!resposta.ok) return undefined;
  const lista = features(await resposta.json());
  if (lista === undefined) return undefined;
  for (const bruto of lista) {
    const f = bruto as { text?: unknown; place_name?: unknown; place_type?: unknown } | null;
    const tipos = Array.isArray(f?.place_type) ? f.place_type : [];
    if (!tipos.some((t) => t === "address" || t === "road" || t === "street")) continue;
    const via = texto(f?.text);
    if (via === "") continue;
    const regiao = semONome(texto(f?.place_name), via)
      .replace(/^\d+[\w-]*,\s*/, "") // a house number right after the street
      .replace(SEM_PAIS, "");
    return { via, regiao };
  }
  return null;
}

/** Photon reverse geocoding, without a key (same service as the keyless search). */
async function enderecoNoPhoton(lat: number, lng: number): Promise<EnderecoAproximado | null | undefined> {
  const url = new URL("https://photon.komoot.io/reverse");
  url.searchParams.set("lat", lat.toFixed(6));
  url.searchParams.set("lon", lng.toFixed(6));
  url.searchParams.set("limit", "1");
  const resposta = await fetch(url, { referrerPolicy: "origin", credentials: "omit" });
  if (!resposta.ok) return undefined;
  const lista = features(await resposta.json());
  if (lista === undefined) return undefined;
  const p = ((lista[0] as { properties?: Record<string, unknown> } | undefined)?.properties ?? {}) as Record<
    string,
    unknown
  >;
  const via = texto(p.street) || (texto(p.type) === "street" ? texto(p.name) : "");
  if (via === "") return null;
  const regiao = [texto(p.district), texto(p.city)].filter((parte, i, todas) => parte !== "" && todas.indexOf(parte) === i);
  return { via, regiao: regiao.join(", ") };
}

/**
 * Street and region near a demanda's point, from the browser: the backend stores no address, only
 * the point snapped to the privacy grid (about 55 m), so this is approximate and has no house
 * number. MapTiler with the panel's key, otherwise Photon; only the point goes out, the same area
 * the mini-map's tiles already ask for. `null` when no street is near, `undefined` on failure.
 */
export async function enderecoAproximado(
  lat: number,
  lng: number,
  tiles: FonteDeTiles,
): Promise<EnderecoAproximado | null | undefined> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return undefined;
  try {
    return tiles.tipo === "maptiler" ? await enderecoNoMapTiler(lat, lng, tiles.chave) : await enderecoNoPhoton(lat, lng);
  } catch {
    return undefined;
  }
}
