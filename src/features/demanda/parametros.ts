/** Occurrences per page of the demanda detail (spec A9). */
export const TAMANHO_PAGINA_OCORRENCIAS = 10;

/** At most this many pages are shown at once (one repository call of `TAMANHO_PAGINA_OCORRENCIAS * n` items). */
export const MAX_PAGINAS_OCORRENCIAS = 10;

/**
 * Demanda id of the URL: a positive integer written without sign, dot, exponent or
 * leading zero, at most 15 digits (always a safe integer). Anything else is "not
 * found": it is never echoed and never sent to the repository.
 */
const ID_DEMANDA = /^[1-9][0-9]{0,14}$/;

export function lerIdDemanda(bruto: string): number | undefined {
  return ID_DEMANDA.test(bruto) ? Number(bruto) : undefined;
}

/**
 * How many pages of occurrences the URL asks for (`?mais=N`, "Mostrar mais"). Invalid,
 * repeated, zero or above the cap falls back to the first page.
 */
export function lerPaginasVisiveis(bruto: string | string[] | undefined): number {
  if (typeof bruto !== "string" || !/^[1-9][0-9]?$/.test(bruto)) return 1;
  const paginas = Number(bruto);
  return paginas <= MAX_PAGINAS_OCORRENCIAS ? paginas : 1;
}
