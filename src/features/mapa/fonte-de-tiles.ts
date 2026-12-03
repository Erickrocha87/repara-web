import "server-only";

import { obterConfig } from "@/server/config";

import type { FonteDeTiles } from "./tipos";

/**
 * Tile source of the maps: MapTiler with `PAINEL_MAPTILER_KEY`, otherwise the OpenStreetMap demo
 * tiles (as the mobile app does without its key). The key is public by nature (the browser uses it).
 */
export function fonteDeTiles(): FonteDeTiles {
  try {
    const chave = obterConfig().chaveMapa;
    return chave === undefined ? { tipo: "osm" } : { tipo: "maptiler", chave };
  } catch {
    // The configuration was validated by the layout; without it there is no key.
    return { tipo: "osm" };
  }
}
