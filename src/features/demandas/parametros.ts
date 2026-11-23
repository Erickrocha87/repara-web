import { normalizarCodigoRastreio } from "@/lib/format/codigo";
import type { Aba, FiltroFila, StatusDemanda } from "@/server/painel/dominio";
import { STATUS_ABERTOS, STATUS_ENCERRADOS } from "@/server/painel/dominio";

/** Items per page of the queue (spec A8). */
export const TAMANHO_PAGINA = 50;

export const ROTA_FILA = "/demandas";

const MAX_TEXTO_BUSCA = 100;
const MAX_BAIRRO = 80;

/** The queue state kept in the URL (spec AC-13), already validated and normalized. */
export type ParametrosFila = {
  aba: Aba;
  situacao?: StatusDemanda;
  categoria?: number;
  bairro?: string;
  q?: string;
  /**
   * Set (`literal=1` in the URL) only by the search action, after it looked a
   * code-shaped text up and found nothing: `q` is then a plain word that happens
   * to look like a code, so the page keeps it as a text search (see `lerParametrosFila`).
   */
  textoLivre?: boolean;
  /** 1-based. */
  pagina: number;
};

/** Shape of Next's `searchParams` (and of a `FormData` flattened to strings). */
export type ParametrosBrutos = Readonly<Record<string, string | string[] | undefined>>;

export type OpcoesDeLeitura = {
  /** Whether the repository backs the neighborhood filter (B9). */
  suportaBairro: boolean;
  /**
   * Categoria ids the repository knows. When given, a `categoria` outside the
   * list falls back to "none"; when omitted the id is only checked for shape.
   */
  categoriaIds?: readonly number[];
  /**
   * Keep a `q` that normalizes to a tracking code. Only the search action sets it,
   * because it must see the typed code to look it up. A page never does: a code is a
   * read capability and must not sit in the URL or the history (AC-15).
   */
  aceitarCodigo?: boolean;
};

// Repeated keys (`?aba=a&aba=b`) arrive as arrays: ambiguous, so they are invalid.
function texto(valor: string | string[] | undefined): string | undefined {
  return typeof valor === "string" ? valor : undefined;
}

/** Drops control characters, trims and caps the length; empty becomes `undefined`. */
function limpar(valor: string | undefined, maximo: number): string | undefined {
  if (valor === undefined) return undefined;
  const semControle = [...valor]
    .filter((caractere) => {
      const codigo = caractere.codePointAt(0) ?? 0;
      return codigo > 31 && codigo !== 127;
    })
    .join("");
  const limpo = semControle.trim().slice(0, maximo).trim();
  return limpo === "" ? undefined : limpo;
}

export function statusDaAba(aba: Aba): readonly StatusDemanda[] {
  return aba === "abertas" ? STATUS_ABERTOS : STATUS_ENCERRADOS;
}

/**
 * Validates and normalizes the query string with own code (no schema library).
 * Every invalid value falls back to its default; nothing is echoed back.
 */
export function lerParametrosFila(
  bruto: ParametrosBrutos,
  opcoes: OpcoesDeLeitura,
): ParametrosFila {
  const aba: Aba = texto(bruto.aba) === "encerradas" ? "encerradas" : "abertas";

  const situacaoBruta = texto(bruto.situacao);
  const situacao = statusDaAba(aba).find((status) => status === situacaoBruta);

  const categoriaBruta = texto(bruto.categoria);
  let categoria: number | undefined;
  if (categoriaBruta !== undefined && /^[1-9]\d{0,9}$/.test(categoriaBruta)) {
    const id = Number(categoriaBruta);
    if (opcoes.categoriaIds === undefined || opcoes.categoriaIds.includes(id)) categoria = id;
  }

  const bairro = opcoes.suportaBairro ? limpar(texto(bruto.bairro), MAX_BAIRRO) : undefined;
  let q = limpar(texto(bruto.q), MAX_TEXTO_BUSCA);
  // A code-shaped `q` in a URL is ignored (it would sit in the history). The only
  // exception is `literal=1`, which the search action adds for a word that looked
  // like a code but matched no demanda (nothing secret in it).
  const textoLivre = texto(bruto.literal) === "1";
  if (
    q !== undefined &&
    !opcoes.aceitarCodigo &&
    !textoLivre &&
    normalizarCodigoRastreio(q) !== undefined
  ) {
    q = undefined;
  }

  const paginaBruta = texto(bruto.pagina);
  const pagina =
    paginaBruta !== undefined && /^[1-9]\d{0,5}$/.test(paginaBruta) ? Number(paginaBruta) : 1;

  const resultado: ParametrosFila = { aba, pagina };
  if (situacao !== undefined) resultado.situacao = situacao;
  if (categoria !== undefined) resultado.categoria = categoria;
  if (bairro !== undefined) resultado.bairro = bairro;
  if (q !== undefined) {
    resultado.q = q;
    if (textoLivre && normalizarCodigoRastreio(q) !== undefined) resultado.textoLivre = true;
  }
  return resultado;
}

/** Flattens a `FormData` to strings (files are ignored) for `lerParametrosFila`. */
export function parametrosDeFormulario(dados: FormData): ParametrosBrutos {
  // No prototype: a key such as `__proto__` or `constructor` is just a key.
  const bruto = Object.create(null) as Record<string, string>;
  for (const [chave, valor] of dados.entries()) {
    if (typeof valor === "string" && !(chave in bruto)) bruto[chave] = valor;
  }
  return bruto;
}

/** Link to the queue with `mudar` applied; defaults are left out. Values are URL-encoded. */
export function hrefDaFila(
  atuais: ParametrosFila,
  mudar: Partial<{ [K in keyof ParametrosFila]: ParametrosFila[K] | undefined }> = {},
): string {
  const p = { ...atuais, ...mudar };
  const busca = new URLSearchParams();
  if (p.aba === "encerradas") busca.set("aba", "encerradas");
  if (p.situacao !== undefined) busca.set("situacao", p.situacao);
  if (p.categoria !== undefined) busca.set("categoria", String(p.categoria));
  if (p.bairro !== undefined) busca.set("bairro", p.bairro);
  if (p.q !== undefined) {
    busca.set("q", p.q);
    if (p.textoLivre) busca.set("literal", "1");
  }
  if (p.pagina !== undefined && p.pagina > 1) busca.set("pagina", String(p.pagina));
  const consulta = busca.toString();
  return consulta === "" ? ROTA_FILA : `${ROTA_FILA}?${consulta}`;
}

/** Whether any filter (not the tab or the page) is active. */
export function temFiltros(p: ParametrosFila): boolean {
  return (
    p.situacao !== undefined ||
    p.categoria !== undefined ||
    p.bairro !== undefined ||
    p.q !== undefined
  );
}

export function paraFiltro(p: ParametrosFila): FiltroFila {
  const filtro: FiltroFila = { aba: p.aba, pagina: p.pagina, tamanho: TAMANHO_PAGINA };
  if (p.situacao !== undefined) filtro.status = p.situacao;
  if (p.categoria !== undefined) filtro.categoriaId = p.categoria;
  if (p.bairro !== undefined) filtro.bairro = p.bairro;
  if (p.q !== undefined) filtro.q = p.q;
  return filtro;
}
