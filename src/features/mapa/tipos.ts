import type { StatusDemanda } from "@/server/painel/dominio";

/** What the map screen needs of one demanda. Plain data: it crosses into Client Components. */
export type DemandaDoMapa = {
  id: number;
  categoria: { id: number; codigo: string; nome: string };
  status: StatusDemanda;
  relatos: number;
  posicaoFila: number;
  latitude: number;
  longitude: number;
  /** Days open, computed on the server; `undefined` when the creation date is invalid. */
  dias: number | undefined;
  numeroProtocolo?: string;
};

export type FonteDeTiles =
  | { tipo: "maptiler"; chave: string }
  /** OpenStreetMap demo tiles: development only, like the mobile app's fallback. */
  | { tipo: "osm" };
