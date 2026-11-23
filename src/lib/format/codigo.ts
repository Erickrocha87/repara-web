/** Crockford base32 without I, L, O, U, 8 characters (spec AC-15, backend tracking code). */
const CODIGO_CANONICO = /^[0-9A-HJKMNP-TV-Z]{8}$/;

/**
 * Canonical tracking code of a search text, or `undefined` when the text is not
 * one: trim, upper case, optional `RPR-` / `RPR ` prefix, no dashes or spaces.
 */
export function normalizarCodigoRastreio(texto: string): string | undefined {
  const limpo = texto
    .trim()
    .toUpperCase()
    .replace(/^RPR[-\s]/, "")
    .replace(/[-\s]/g, "");
  return CODIGO_CANONICO.test(limpo) ? limpo : undefined;
}
