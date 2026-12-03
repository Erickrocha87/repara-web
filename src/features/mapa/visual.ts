/**
 * Category colours and glyphs of the map markers (design tokens `--c-*` of Servidor.dc.html; the
 * same values as `--color-categoria-*-fg` in `globals.css`). Markers are Leaflet DOM, not React, so
 * the glyphs are SVG markup strings with the same paths as `ui/Icon.tsx`.
 */

const CORES: ReadonlyMap<string, string> = new Map([
  ["BURACO", "#C9500C"],
  ["ESGOTO", "#0A6A94"],
  ["POSTE_CAIDO", "#6442C2"],
  ["DEJETO", "#7A5718"],
]);

/** Unknown category (the backend may add one): ink-2. */
const COR_GENERICA = "#4E5A56";

export function corDaCategoria(codigo: string): string {
  return CORES.get(codigo) ?? COR_GENERICA;
}

const GLIFOS: ReadonlyMap<string, string> = new Map([
  [
    "BURACO",
    '<path d="M3 18.5h18"/><path d="M5.6 13.6c.4-2.1 3-3.5 6.3-3.5 3.4 0 6.1 1.4 6.6 3.3.4 1.8-2 3-6.5 3s-6.8-1-6.4-2.8Z"/><path d="M12 10.1 11.2 6.6M15.9 10.8l1.7-2.4M8.1 11 6.3 8.9"/>',
  ],
  ["ESGOTO", '<circle cx="12" cy="12" r="8.5"/><path d="M6.2 9h11.6M4.6 12h14.8M6.2 15h11.6"/>'],
  [
    "POSTE_CAIDO",
    '<path d="M3 20.5h8"/><path d="M6.5 20.5 15.8 6"/><path d="M15.8 6l3.7 1.7"/><path d="M18.3 7.2l-1 2.5 2.4 1 1-2.5"/>',
  ],
  [
    "DEJETO",
    '<path d="M9 3.8c1 .9 2 1.4 3 1.4s2-.5 3-1.4"/><path d="M10 6.4h4"/><path d="M10 6.4C6.7 8.2 5 11.4 5 14.6 5 18.2 7.9 20.4 12 20.4s7-2.2 7-5.8c0-3.2-1.7-6.4-5-8.2"/>',
  ],
]);

const GLIFO_GENERICO =
  '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.4 1.4 0 0 1 0 2l-6.7 6.7a1.4 1.4 0 0 1-2 0l-8.3-8.3Z"/>';

/** A 16 px decorative glyph in `currentColor`. Static markup only: no data is interpolated. */
export function glifoDaCategoria(codigo: string): string {
  const caminhos = GLIFOS.get(codigo) ?? GLIFO_GENERICO;
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${caminhos}</svg>`;
}
