/** Occurrences per page of the demanda detail by default (spec A9). */
export const TAMANHO_PAGINA_OCORRENCIAS = 10;

/** Page sizes the "Exibir [N] por página" of the occurrences offers (the backend allows up to 100). */
export const OPCOES_TAMANHO_OCORRENCIAS = [10, 25, 50] as const;

/** Page size of the URL (`?tamanho=N`): one of the options, else the default. */
export function lerTamanhoOcorrencias(bruto: string | string[] | undefined): number {
  return OPCOES_TAMANHO_OCORRENCIAS.find((opcao) => String(opcao) === bruto) ?? TAMANHO_PAGINA_OCORRENCIAS;
}

/** Link to a page of the occurrences, landing on the list; the default size and page 1 are left out. */
export function hrefDasOcorrencias(demandaId: number, pagina: number, tamanho: number): string {
  const consulta = new URLSearchParams();
  if (tamanho !== TAMANHO_PAGINA_OCORRENCIAS) consulta.set("tamanho", String(tamanho));
  if (pagina > 1) consulta.set("pagina", String(pagina));
  const texto = consulta.toString();
  return `/demandas/${demandaId}${texto === "" ? "" : `?${texto}`}#ocorrencias`;
}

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
 * Page of occurrences the URL asks for (`?pagina=N`, from 1). Invalid, repeated, zero or absurdly
 * large (more than 4 digits) falls back to the first page; a page past the end is handled by the
 * page (it shows the last one).
 */
export function lerPaginaOcorrencias(bruto: string | string[] | undefined): number {
  if (typeof bruto !== "string" || !/^[1-9][0-9]{0,3}$/.test(bruto)) return 1;
  return Number(bruto);
}
