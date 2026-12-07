"use client";

import "leaflet/dist/leaflet.css";

import type * as Leaflet from "leaflet";
import { useEffect, useRef } from "react";

import { corDaCategoria } from "@/features/mapa/visual";
import type { FonteDeTiles } from "@/features/mapa/tipos";

function camadaDeTiles(L: typeof Leaflet, tiles: FonteDeTiles): Leaflet.TileLayer {
  const url =
    tiles.tipo === "maptiler"
      ? `https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(tiles.chave)}`
      : "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
  const atribuicao =
    tiles.tipo === "maptiler"
      ? '<a href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener noreferrer">© MapTiler</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OSM</a>'
      : '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OSM</a>';
  return L.tileLayer(url, { attribution: atribuicao, maxZoom: 19, referrerPolicy: "origin" });
}

/**
 * Static mini-map of the demanda (design: the grouping radius as a dashed circle around the demanda
 * point). The point is the backend's privacy-grid node, never a citizen's position. Not interactive:
 * the full map is the "Mapa" screen.
 */
export function MiniMapa({
  latitude,
  longitude,
  raioMetros,
  categoriaCodigo,
  tiles,
}: {
  latitude: number;
  longitude: number;
  raioMetros: number;
  categoriaCodigo: string;
  tiles: FonteDeTiles;
}) {
  const elemento = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let mapa: Leaflet.Map | undefined;
    let cancelado = false;
    const alvo = elemento.current;
    if (alvo === null) return;
    void import("leaflet").then((modulo) => {
      if (cancelado) return;
      const L = (modulo.default ?? modulo) as typeof Leaflet;
      mapa = L.map(alvo, {
        zoomControl: false,
        dragging: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        keyboard: false,
        touchZoom: false,
        attributionControl: true,
      });
      mapa.attributionControl.setPrefix(false);
      camadaDeTiles(L, tiles).addTo(mapa);
      const cor = corDaCategoria(categoriaCodigo);
      L.circle([latitude, longitude], {
        radius: Math.max(10, raioMetros),
        color: cor,
        weight: 1.5,
        opacity: 0.6,
        dashArray: "5 5",
        fillColor: cor,
        fillOpacity: 0.06,
        interactive: false,
      }).addTo(mapa);
      L.circleMarker([latitude, longitude], {
        radius: 7,
        color: "#FFFFFF",
        weight: 2,
        fillColor: cor,
        fillOpacity: 1,
        interactive: false,
      }).addTo(mapa);
      // Not `circulo.getBounds()`: a circle needs the map's view (zoom) to compute its bounds, and
      // the map has none yet. The square around the point is the same extent, view-free.
      mapa.fitBounds(L.latLng(latitude, longitude).toBounds(2 * Math.max(10, raioMetros)).pad(0.35));
    });
    return () => {
      cancelado = true;
      mapa?.remove();
    };
  }, [latitude, longitude, raioMetros, categoriaCodigo, tiles]);

  return (
    <div
      ref={elemento}
      role="img"
      aria-label={`Mapa da região da demanda, com o raio de agrupamento de ${Math.round(raioMetros)} m`}
      className="relative z-0 h-[180px] w-full"
    />
  );
}
