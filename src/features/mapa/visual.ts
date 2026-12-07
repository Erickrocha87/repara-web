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
const COR_GENERICA = "#44504C";

export function corDaCategoria(codigo: string): string {
  return CORES.get(codigo) ?? COR_GENERICA;
}

const GLIFOS: ReadonlyMap<string, string> = new Map([
  [
    "BURACO",
    '<path d="M4.5 21 9.2 3M19.5 21 14.8 3"/><path d="M12 3v2.2M12 18.6V21"/><ellipse cx="12" cy="12.4" rx="4.4" ry="2.5"/><path d="M9.2 13.4c1.6.9 4 .9 5.6 0"/>',
  ],
  [
    "ESGOTO",
    '<ellipse cx="12" cy="17" rx="8" ry="3.2"/><path d="M8.5 17h7M10 15.4h4M10 18.6h4"/><path d="M12 4c1.7 2.1 2.6 3.5 2.6 4.8a2.6 2.6 0 0 1-5.2 0C9.4 7.5 10.3 6.1 12 4Z"/><path d="M6.4 9c.9 1.1 1.4 1.9 1.4 2.6a1.4 1.4 0 0 1-2.8 0c0-.7.5-1.5 1.4-2.6Z"/><path d="M17.6 9c.9 1.1 1.4 1.9 1.4 2.6a1.4 1.4 0 0 1-2.8 0c0-.7.5-1.5 1.4-2.6Z"/>',
  ],
  [
    "POSTE_CAIDO",
    '<path d="M3 20.5h18"/><path d="M6 20.5v-2L15.6 7l3 1.3"/><path d="m18.2 8.1 2.6 1.1-1 2.3-2.4-1Z"/><path d="M10.4 4.2a9 9 0 0 1 3.4-.4M7.4 6.7a9 9 0 0 1 1.6-1.5"/>',
  ],
  [
    "DEJETO",
    '<path d="m9.6 3.8 2.4 2.4 2.4-2.4"/><path d="M9.8 7.2h4.4"/><path d="M9.8 7.2C6.6 9 5 12 5 15.1 5 18.7 7.9 20.6 12 20.6s7-1.9 7-5.5c0-3.1-1.6-6.1-4.8-7.9"/><path d="M10.4 12c.7 1.6.6 3.6-.3 5.2"/>',
  ],
]);

const GLIFO_GENERICO =
  '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.4 1.4 0 0 1 0 2l-6.7 6.7a1.4 1.4 0 0 1-2 0l-8.3-8.3Z"/>';

/** A 16 px decorative glyph in `currentColor`. Static markup only: no data is interpolated. */
export function glifoDaCategoria(codigo: string): string {
  const caminhos = GLIFOS.get(codigo) ?? GLIFO_GENERICO;
  return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${caminhos}</svg>`;
}
