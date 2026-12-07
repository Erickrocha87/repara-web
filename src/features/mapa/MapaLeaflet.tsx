"use client";

import "leaflet/dist/leaflet.css";

import type * as Leaflet from "leaflet";
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";

import { rotuloSituacao } from "@/ui/StatusPill";

import { agrupar, contarPorCategoria, fatiasConicas } from "./agrupamento";
import type { DemandaDoMapa, FonteDeTiles } from "./tipos";
import { corDaCategoria, glifoDaCategoria } from "./visual";

/** Imperative controls of the map (zoom buttons, "Ver a cidade inteira", address search). */
export type ControleDoMapa = {
  aproximar(): void;
  afastar(): void;
  verTudo(): void;
  irPara(caixa: { oeste: number; sul: number; leste: number; norte: number } | { lat: number; lng: number }): void;
  /** Centre of the view, for the address search to rank nearby places first. */
  centro(): { lat: number; lng: number } | undefined;
};

/** Screen distance under which markers join one group (design "Grupo: clique para aproximar"). */
const RAIO_GRUPO_PX = 46;
/** From this zoom on markers are never grouped (privacy grid nodes can still coincide). */
const ZOOM_SEM_GRUPO = 18;
/** Used only when there is nothing to fit (no open demanda). Assumption: the design's city. */
const CENTRO_PADRAO: [number, number] = [-30.0346, -51.2177];

function urlDosTiles(tiles: FonteDeTiles): { url: string; atribuicao: string } {
  if (tiles.tipo === "maptiler") {
    return {
      // Same style and raster size as the mobile app (ADR-006 of `../repara`). `{r}` is `@2x` on retina.
      url: `https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(tiles.chave)}`,
      atribuicao:
        '<a href="https://www.maptiler.com/copyright/" target="_blank" rel="noopener noreferrer">© MapTiler</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>',
    };
  }
  return {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    atribuicao:
      '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>',
  };
}

function rotuloDoMarcador(d: DemandaDoMapa): string {
  return `${d.categoria.nome}, ${d.relatos === 1 ? "1 relato" : `${d.relatos} relatos`}, ${rotuloSituacao(d.status)}`;
}

/** Marker of one demanda (design "mk"): category disc plus the report count. Numbers only. */
function htmlDoMarcador(d: DemandaDoMapa, destacada: boolean): string {
  const cor = corDaCategoria(d.categoria.codigo);
  const numero = d.relatos > 1 || destacada ? `<span class="mk-n">${d.relatos}</span>` : "";
  // The highlighted marker (its row in the side list is hovered or focused) turns ink (CSS
  // `.mk-sel`); the category disc keeps its colour.
  return `<span class="${destacada ? "mk mk-sel" : "mk"}"><span class="mk-i" style="background:${cor}">${glifoDaCategoria(d.categoria.codigo)}</span>${numero}</span>`;
}

/** Group marker (design "mk-mix"): a ring split by category with the number of demandas. */
function htmlDoGrupo(itens: readonly DemandaDoMapa[]): string {
  const anel = fatiasConicas(
    contarPorCategoria(itens, (d) => d.categoria.codigo),
    corDaCategoria,
  );
  const tamanho = itens.length >= 10 ? 48 : 44;
  return `<span class="mk-mix" style="width:${tamanho}px;height:${tamanho}px;background:${anel}"><span>${itens.length}</span></span>`;
}

/**
 * The Leaflet map. Leaflet touches `window`, so it is imported inside the effect (client only).
 * Markers are rebuilt on every view change, filter or highlight: the panel never has more than a
 * few hundred demandas (`LIMITE_MAPA`), so this stays cheap. The tile requests go to MapTiler (or
 * OpenStreetMap in development) with only the page origin as referrer, never the path or query.
 */
export function MapaLeaflet({
  demandas,
  destacadaId,
  aoClicarMarcador,
  aoMudarArea,
  tiles,
  ref,
}: {
  demandas: readonly DemandaDoMapa[];
  /** Drawn in ink, on top and never grouped, so a hovered row always finds its marker. */
  destacadaId: number | undefined;
  aoClicarMarcador: (id: number) => void;
  /** Ids of the demandas inside the visible area, after every move. */
  aoMudarArea: (ids: ReadonlySet<number>) => void;
  tiles: FonteDeTiles;
  ref?: Ref<ControleDoMapa>;
}) {
  const elemento = useRef<HTMLDivElement>(null);
  const estado = useRef<{
    L: typeof Leaflet;
    mapa: Leaflet.Map;
    camada: Leaflet.LayerGroup;
  } | null>(null);
  // Latest props for Leaflet callbacks, which outlive a render.
  const atuais = useRef({ demandas, destacadaId, aoClicarMarcador, aoMudarArea });
  useLayoutEffect(() => {
    atuais.current = { demandas, destacadaId, aoClicarMarcador, aoMudarArea };
  });

  function desenhar() {
    const s = estado.current;
    if (s === null) return;
    const { L, mapa, camada } = s;
    const { demandas: lista, destacadaId: destacada } = atuais.current;
    camada.clearLayers();

    const area = mapa.getBounds();
    const visiveis = new Set<number>();
    for (const d of lista) {
      if (area.contains([d.latitude, d.longitude])) visiveis.add(d.id);
    }
    atuais.current.aoMudarArea(visiveis);

    const semGrupo = mapa.getZoom() >= ZOOM_SEM_GRUPO;
    const pontos = lista
      .filter((d) => d.id !== destacada)
      .map((d) => {
        const p = mapa.latLngToLayerPoint([d.latitude, d.longitude]);
        return { item: d, x: p.x, y: p.y };
      });
    const grupos = agrupar(pontos, semGrupo ? 0 : RAIO_GRUPO_PX);

    for (const grupo of grupos) {
      const posicao = mapa.layerPointToLatLng([grupo.x, grupo.y]);
      if (grupo.itens.length === 1 || semGrupo) {
        for (const d of grupo.itens) {
          const marcador = L.marker([d.latitude, d.longitude], {
            icon: L.divIcon({ className: "mk-wrap", html: htmlDoMarcador(d, false), iconSize: [0, 0], iconAnchor: [0, 0] }),
            keyboard: true,
            title: rotuloDoMarcador(d),
            alt: rotuloDoMarcador(d),
            riseOnHover: true,
          });
          marcador.on("click", () => atuais.current.aoClicarMarcador(d.id));
          marcador.on("add", () => {
            marcador.getElement()?.setAttribute("aria-label", rotuloDoMarcador(d));
          });
          camada.addLayer(marcador);
        }
        continue;
      }
      const rotulo = `${grupo.itens.length} demandas nesta região. Aproximar`;
      const marcador = L.marker(posicao, {
        icon: L.divIcon({ className: "mk-wrap", html: htmlDoGrupo(grupo.itens), iconSize: [0, 0], iconAnchor: [0, 0] }),
        keyboard: true,
        title: rotulo,
        alt: rotulo,
      });
      marcador.on("click", () => {
        const caixa = L.latLngBounds(grupo.itens.map((d) => [d.latitude, d.longitude] as [number, number]));
        mapa.flyToBounds(caixa.pad(0.25), { maxZoom: ZOOM_SEM_GRUPO, duration: 0.5 });
      });
      marcador.on("add", () => marcador.getElement()?.setAttribute("aria-label", rotulo));
      camada.addLayer(marcador);
    }

    const sel = lista.find((d) => d.id === destacada);
    if (sel !== undefined) {
      const rotulo = `Em destaque: ${rotuloDoMarcador(sel)}`;
      const marcador = L.marker([sel.latitude, sel.longitude], {
        icon: L.divIcon({ className: "mk-wrap", html: htmlDoMarcador(sel, true), iconSize: [0, 0], iconAnchor: [0, 0] }),
        keyboard: true,
        title: rotulo,
        alt: rotulo,
        zIndexOffset: 1000,
      });
      marcador.on("click", () => atuais.current.aoClicarMarcador(sel.id));
      marcador.on("add", () => marcador.getElement()?.setAttribute("aria-label", rotulo));
      camada.addLayer(marcador);
    }
  }

  function caixaDeTudo(L: typeof Leaflet): Leaflet.LatLngBounds | undefined {
    const lista = atuais.current.demandas;
    if (lista.length === 0) return undefined;
    return L.latLngBounds(lista.map((d) => [d.latitude, d.longitude] as [number, number]));
  }

  useEffect(() => {
    let cancelado = false;
    const alvo = elemento.current;
    if (alvo === null) return;
    void import("leaflet").then((modulo) => {
      if (cancelado || estado.current !== null) return;
      const L = (modulo.default ?? modulo) as typeof Leaflet;
      const mapa = L.map(alvo, { zoomControl: false, attributionControl: true, minZoom: 4 });
      const { url, atribuicao } = urlDosTiles(tiles);
      L.tileLayer(url, {
        attribution: atribuicao,
        maxZoom: 19,
        detectRetina: false,
        // The page sends no referrer at all (next.config.ts); a MapTiler key restricted to the
        // panel's origin needs the origin, and only the origin is sent.
        referrerPolicy: "origin",
        // Calmer base map so the category markers stand out (owner decision 2026-12-04, board
        // "Mapa · proposta A"). Utility classes, not globals.css: Tailwind sees them in this file.
        className: "saturate-[.55] brightness-[1.04] contrast-[.92]",
      }).addTo(mapa);
      mapa.attributionControl.setPrefix(false);
      const camada = L.layerGroup().addTo(mapa);
      estado.current = { L, mapa, camada };

      const caixa = caixaDeTudo(L);
      if (caixa === undefined) mapa.setView(CENTRO_PADRAO, 12);
      else mapa.fitBounds(caixa.pad(0.08), { maxZoom: 16 });
      mapa.on("zoomend moveend", desenhar);
      desenhar();
    });
    return () => {
      cancelado = true;
      estado.current?.mapa.remove();
      estado.current = null;
    };
    // The map is created once; data changes are drawn by the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // `desenhar` reads the latest props through `atuais`.
    desenhar();
  }, [demandas, destacadaId]);

  useImperativeHandle(ref, () => ({
    aproximar: () => estado.current?.mapa.zoomIn(),
    afastar: () => estado.current?.mapa.zoomOut(),
    verTudo: () => {
      const s = estado.current;
      if (s === null) return;
      const caixa = caixaDeTudo(s.L);
      if (caixa === undefined) s.mapa.setView(CENTRO_PADRAO, 12);
      else s.mapa.flyToBounds(caixa.pad(0.08), { maxZoom: 16, duration: 0.5 });
    },
    centro: () => {
      const c = estado.current?.mapa.getCenter();
      return c === undefined ? undefined : { lat: c.lat, lng: c.lng };
    },
    irPara: (destino) => {
      const s = estado.current;
      if (s === null) return;
      if ("lat" in destino) {
        s.mapa.flyTo([destino.lat, destino.lng], 16, { duration: 0.6 });
      } else {
        s.mapa.flyToBounds(
          [
            [destino.sul, destino.oeste],
            [destino.norte, destino.leste],
          ],
          { maxZoom: 17, duration: 0.6 },
        );
      }
    },
  }));

  return <div ref={elemento} className="absolute inset-0 z-0" />;
}
