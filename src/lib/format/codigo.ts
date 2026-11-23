/** Crockford base32 without I, L, O, U, 8 characters (spec AC-15, backend tracking code). */
const CODIGO_CANONICO = /^[0-9A-HJKMNP-TV-Z]{8}$/;

/**
 * Display form `RPR-XXXX-XXXX` of a canonical tracking code (spec AC-25), or `undefined` when
 * the value is not a canonical code (the caller then shows "Código indisponível" rather than
 * whatever the repository sent). The display form is never stored or sent back.
 */
export function formatarCodigoRastreio(codigo: string): string | undefined {
  return CODIGO_CANONICO.test(codigo) ? `RPR-${codigo.slice(0, 4)}-${codigo.slice(4)}` : undefined;
}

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
