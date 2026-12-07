import { limparTextoDeBusca } from "@/lib/format/busca";
import { contemCodigoRastreio, normalizarCodigoRastreio } from "@/lib/format/codigo";
import type { Aba, FiltroFila, StatusDemanda } from "@/server/painel/dominio";
import {
  MAX_DESLOCAMENTO_FILA,
  STATUS_ABERTOS,
  STATUS_ENCERRADOS,
} from "@/server/painel/dominio";

/** Default items per page of the queue (owner decision 2026-12-04; was 50, spec A8). */
export const TAMANHO_PAGINA = 10;

/** Page sizes the queue offers. All within the backend's `MAX_TAMANHO_PAGINA` (100). */
export const OPCOES_TAMANHO_PAGINA = [10, 25, 50, 100] as const;

/** Last page whose offset the backend still accepts. */
export function ultimaPaginaPermitida(tamanho: number): number {
  return Math.floor(MAX_DESLOCAMENTO_FILA / tamanho) + 1;
}

export const ROTA_FILA = "/demandas";

const MAX_BAIRRO = 80;

/** The queue state kept in the URL (spec AC-13), already validated and normalized. */
export type ParametrosFila = {
  aba: Aba;
  situacao?: StatusDemanda;
  categoria?: number;
  bairro?: string;
  q?: string;
  /** 1-based. */
  pagina: number;
  /** Items per page, one of `OPCOES_TAMANHO_PAGINA`; absent means `TAMANHO_PAGINA`. */
  tamanho?: number;
};

/** Items per page of a queue state (the default when the URL has none). */
export function tamanhoDaPagina(p: ParametrosFila): number {
  return p.tamanho ?? TAMANHO_PAGINA;
}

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
   * Keep a `q` that is or carries a tracking code (never a `bairro`). Only the search action sets it,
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

/** Whether a value is or carries a tracking code (decisions A-14 and A-15). */
function ehOuContemCodigo(valor: string): boolean {
  return normalizarCodigoRastreio(valor) !== undefined || contemCodigoRastreio(valor);
}

// The uncut text is checked too, so the length cap cannot leave part of a code behind.
function carregaCodigo(bruto: string, limpo: string | undefined): boolean {
  return ehOuContemCodigo(bruto) || (limpo !== undefined && ehOuContemCodigo(limpo));
}

function limparBairro(bruto: string): string | undefined {
  return limpar(bruto, MAX_BAIRRO);
}

/**
 * Whether the address has a tracking code in `q` or `bairro` (repeated keys included), which
 * `lerParametrosFila` drops. The page then redirects to the clean address. The values that
 * function keeps never answer `true` here, so the redirect cannot loop.
 */
export function temCodigoNaUrl(bruto: ParametrosBrutos): boolean {
  const campos = [
    { valor: bruto.q, limparCampo: limparTextoDeBusca },
    { valor: bruto.bairro, limparCampo: limparBairro },
  ];
  return campos.some(({ valor, limparCampo }) =>
    [valor ?? []].flat().some((item) => carregaCodigo(item, limparCampo(item))),
  );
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

  // A `bairro` that carries a tracking code is always ignored.
  const textoDoBairro = opcoes.suportaBairro ? texto(bruto.bairro) : undefined;
  let bairro = textoDoBairro === undefined ? undefined : limparBairro(textoDoBairro);
  if (textoDoBairro !== undefined && carregaCodigo(textoDoBairro, bairro)) bairro = undefined;
  // The search text follows the backend's rules (code points, refused characters).
  const textoDaBusca = texto(bruto.q);
  let q = textoDaBusca === undefined ? undefined : limparTextoDeBusca(textoDaBusca);
  // A `q` that is or carries a tracking code is ignored, with no exception on a page: it
  // would sit in the history and reach the backend (decision A-14).
  if (textoDaBusca !== undefined && !opcoes.aceitarCodigo && carregaCodigo(textoDaBusca, q)) {
    q = undefined;
  }

  // Only the offered sizes; anything else (and the default itself) leaves the field out.
  const tamanhoBruto = texto(bruto.tamanho);
  const tamanho = OPCOES_TAMANHO_PAGINA.find((opcao) => String(opcao) === tamanhoBruto);

  const paginaBruta = texto(bruto.pagina);
  const paginaPedida =
    paginaBruta !== undefined && /^[1-9]\d{0,5}$/.test(paginaBruta) ? Number(paginaBruta) : 1;
  const pagina = paginaPedida <= ultimaPaginaPermitida(tamanho ?? TAMANHO_PAGINA) ? paginaPedida : 1;

  const resultado: ParametrosFila = { aba, pagina };
  if (tamanho !== undefined && tamanho !== TAMANHO_PAGINA) resultado.tamanho = tamanho;
  if (situacao !== undefined) resultado.situacao = situacao;
  if (categoria !== undefined) resultado.categoria = categoria;
  if (bairro !== undefined) resultado.bairro = bairro;
  if (q !== undefined) resultado.q = q;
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
  if (p.q !== undefined) busca.set("q", p.q);
  if (p.pagina !== undefined && p.pagina > 1) busca.set("pagina", String(p.pagina));
  if (p.tamanho !== undefined && p.tamanho !== TAMANHO_PAGINA) busca.set("tamanho", String(p.tamanho));
  const consulta = busca.toString();
  return consulta === "" ? ROTA_FILA : `${ROTA_FILA}?${consulta}`;
}

/** Whether any filter (not the tab, the page or its size) is active. */
export function temFiltros(p: ParametrosFila): boolean {
  return (
    p.situacao !== undefined ||
    p.categoria !== undefined ||
    p.bairro !== undefined ||
    p.q !== undefined
  );
}

export function paraFiltro(p: ParametrosFila): FiltroFila {
  const filtro: FiltroFila = { aba: p.aba, pagina: p.pagina, tamanho: tamanhoDaPagina(p) };
  if (p.situacao !== undefined) filtro.status = p.situacao;
  if (p.categoria !== undefined) filtro.categoriaId = p.categoria;
  if (p.bairro !== undefined) filtro.bairro = p.bairro;
  if (p.q !== undefined) filtro.q = p.q;
  return filtro;
}
