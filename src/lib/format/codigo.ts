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

// Any dash (`\p{Pd}` and the minus sign), underscore or white space.
const SEPARADORES = /[\p{Pd}−_\s]+/gu;
// The same plus `.`, `/`, `:` and the middle dot (decision A-15).
const SEPARADORES_AMPLOS = /[\p{Pd}−_\s./:·]+/gu;
// `RPR`, any punctuation, then 4 + 4 code characters. A lookahead, so every `RPR` in the
// text is tried. Group 1 is the whole form, 2 and 3 the code, 4 a letter or digit right
// after it. Separators and code characters are disjoint: no catastrophic backtracking.
const CODIGO_COM_PREFIXO =
  /(?=(RPR[\p{P}\p{S}\s]*([0-9A-HJKMNP-TV-Z]{4})[\p{Pd}−_\s./:·]*([0-9A-HJKMNP-TV-Z]{4}))([\p{L}\p{N}])?)/gu;
const CODIGO_INTEIRO = /^(?:RPR)?([0-9A-HJKMNP-TV-Z]{8})$/;
// What delimits a word: anything but letters, combining marks and numbers.
const FORA_DE_PALAVRA = /[^\p{L}\p{M}\p{N}]+/u;
// Invisible characters are removed; tabs and line breaks stay, as separators.
const INVISIVEIS = /(?![\t\n\v\f\r])\p{C}/gu;

function misturaLetrasEDigitos(texto: string): boolean {
  return /[A-Z]/.test(texto) && /\d/.test(texto);
}

function contemCodigoComPrefixo(limpo: string): boolean {
  for (const [, forma = "", inicio = "", fim = "", seguinte] of limpo.matchAll(CODIGO_COM_PREFIXO)) {
    const codigo = inicio + fim;
    if (misturaLetrasEDigitos(codigo)) return true;
    // Without the mix it must end there, and digits with a slash are a protocol
    // (`RPR 2026/0001`).
    if (seguinte === undefined && !(/^\d+$/.test(codigo) && forma.includes("/"))) return true;
  }
  return false;
}

/**
 * Whether a search text carries a tracking code in some form, including those
 * `normalizarCodigoRastreio` does not accept (decision A-15, privacy over search):
 * - a prefixed code anywhere in the text, with any punctuation after `RPR`;
 * - a whole text that is a code once dashes, underscores and spaces are removed, or, when
 *   it mixes letters and digits, once `.`, `/`, `:` and the middle dot are removed too;
 * - a standalone word of 8 code characters that mixes letters and digits.
 * It only tells that the text must not go into a URL; it is not a lookup key. A bare code
 * split in two groups in the middle of a sentence is not detected.
 */
export function contemCodigoRastreio(texto: string): boolean {
  const limpo = texto.normalize("NFKC").replace(INVISIVEIS, "").toUpperCase();
  if (contemCodigoComPrefixo(limpo)) return true;
  if (CODIGO_INTEIRO.test(limpo.replace(SEPARADORES, ""))) return true;
  const inteiro = CODIGO_INTEIRO.exec(limpo.replace(SEPARADORES_AMPLOS, ""))?.[1];
  if (inteiro !== undefined && misturaLetrasEDigitos(inteiro)) return true;
  return limpo
    .split(FORA_DE_PALAVRA)
    .some((palavra) => CODIGO_CANONICO.test(palavra) && misturaLetrasEDigitos(palavra));
}
