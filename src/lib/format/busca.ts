/** Longest search text the backend accepts, in Unicode code points (not UTF-16 units). */
export const MAX_PONTOS_BUSCA = 100;

// Control, format (zero-width, bidirectional), private-use, unassigned and unpaired
// surrogate characters (`\p{C}`), plus line and paragraph separators.
const RECUSADOS = /[\p{C}\p{Zl}\p{Zp}]/gu;
// The backend refuses more than 3 combining marks in a row: the extra ones are dropped.
const MARCAS_DEMAIS = /(\p{M}{3})\p{M}+/gu;

/**
 * Makes a typed search text acceptable to the backend's `q` rule (panel API contract,
 * "Queue query"; backend `TextoPainel`): NFC, no refused character, at most 3 combining
 * marks in a row, trimmed, at most `MAX_PONTOS_BUSCA` code points. What cannot be sent
 * is dropped rather than refused. Blank results are `undefined` (search off). Applying
 * it twice gives the same text.
 */
export function limparTextoDeBusca(texto: string): string | undefined {
  const aceito = texto
    .normalize("NFC")
    .replace(RECUSADOS, "")
    // Again: removing an invisible character can join a letter and its accent.
    .normalize("NFC")
    .replace(MARCAS_DEMAIS, "$1")
    .trim();
  const limpo = Array.from(aceito).slice(0, MAX_PONTOS_BUSCA).join("").trim();
  return limpo === "" ? undefined : limpo;
}
