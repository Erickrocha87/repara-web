import Link from "next/link";

import { cn } from "@/ui/cn";
import { Icon } from "@/ui/Icon";

import {
  hrefDaFila,
  OPCOES_TAMANHO_PAGINA,
  ultimaPaginaPermitida,
  type ParametrosFila,
} from "./parametros";
import { TamanhoDaPagina } from "./TamanhoDaPagina";

// Design "btn-s btn-sm" (38 px) inside the panel footer. Layout and colors are separate on purpose:
// `cn` only joins classes, so two background or text colors on one element would fight by CSS
// order (the current page once rendered white on white).
const BOTAO = "inline-flex h-[38px] items-center justify-center gap-1.5 rounded-10 text-[14.5px] font-bold tabular-nums";
const NORMAL = "bg-white text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)]";
const LINK = "hover:bg-hover hover:shadow-[inset_0_0_0_1px_var(--color-ctl)]";
const NUMERO = "min-w-[38px] px-2";
const ATUAL = "bg-brand text-white hover:bg-brand-hover";

/** Pages around the current one always show; the rest collapse into a gap ("…"). */
const VIZINHOS = 1;
/** Up to this many pages, every number shows and there is no gap. */
const SEM_RETICENCIAS = 7;

/**
 * Page numbers to show, with `"…"` for each gap: the first and last page, the current one and its
 * neighbours. Near either end the run is widened so the row keeps the same length.
 */
export function paginasVisiveis(atual: number, total: number): (number | "…")[] {
  if (total <= SEM_RETICENCIAS) return Array.from({ length: total }, (_, i) => i + 1);
  const borda = 3 + VIZINHOS; // first page, gap, current with neighbours
  let inicio = Math.max(2, atual - VIZINHOS);
  let fim = Math.min(total - 1, atual + VIZINHOS);
  if (atual <= borda) {
    inicio = 2;
    fim = borda + VIZINHOS;
  } else if (atual > total - borda) {
    inicio = total - borda - VIZINHOS + 1;
    fim = total - 1;
  }
  const meio = Array.from({ length: fim - inicio + 1 }, (_, i) => inicio + i);
  return [1, ...(inicio > 2 ? ["…" as const] : []), ...meio, ...(fim < total - 1 ? ["…" as const] : []), total];
}

/**
 * Queue footer: on the left the page size ("Exibir [10] por página") and the shown range; on the
 * right "Anterior", the page numbers and "Próxima". Hidden only when the whole queue fits in the
 * smallest page size (the selector would change nothing). An unavailable direction stays visible but
 * is not a link. Pages past the backend's offset limit are not offered, and a note says so.
 */
export function Paginacao({
  parametros,
  total,
  tamanho,
}: {
  parametros: ParametrosFila;
  total: number;
  tamanho: number;
}) {
  if (total <= OPCOES_TAMANHO_PAGINA[0]) return null;
  const paginasDoTotal = Math.max(1, Math.ceil(total / tamanho));
  const totalPaginas = Math.min(paginasDoTotal, ultimaPaginaPermitida(tamanho));
  const pagina = Math.min(parametros.pagina, totalPaginas);
  const primeiro = (pagina - 1) * tamanho + 1;
  const ultimo = Math.min(pagina * tamanho, total);

  return (
    <div className="flex flex-col gap-2 border-t border-line px-5 py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <TamanhoDaPagina parametros={parametros} />
          <p className="text-[14.5px] text-ink-2 tabular-nums">
            <b className="font-bold text-ink">
              {primeiro}–{ultimo}
            </b>{" "}
            de {total}
          </p>
        </div>

        {totalPaginas > 1 ? (
          <NavegacaoDePaginas
            pagina={pagina}
            totalPaginas={totalPaginas}
            href={(numero) => hrefDaFila(parametros, { pagina: numero })}
          />
        ) : null}
      </div>
      {paginasDoTotal > totalPaginas ? (
        <p className="text-right text-[13.5px] text-ink-3">
          A fila mostra até {totalPaginas * tamanho} demandas. Use os filtros ou a busca para ver as
          demais.
        </p>
      ) : null}
    </div>
  );
}

/**
 * "Anterior", the page numbers (with gaps) and "Próxima", as links. An unavailable direction stays
 * visible but is not a link. Shared by the queue and the occurrences of a demanda.
 */
export function NavegacaoDePaginas({
  pagina,
  totalPaginas,
  href,
}: {
  pagina: number;
  totalPaginas: number;
  href: (pagina: number) => string;
}) {
  const temAnterior = pagina > 1;
  const temProxima = pagina < totalPaginas;
  return (
    <nav aria-label="Paginação">
      <ul className="flex flex-wrap items-center gap-1.5">
        <li>
          {temAnterior ? (
            <Link href={href(pagina - 1)} rel="prev" className={cn(BOTAO, NORMAL, LINK, "pr-3.5 pl-2.5")}>
              <Icon name="back" size={16} />
              Anterior
            </Link>
          ) : (
            <span aria-disabled="true" className={cn(BOTAO, NORMAL, "pr-3.5 pl-2.5 opacity-50")}>
              <Icon name="back" size={16} />
              Anterior
            </span>
          )}
        </li>
        {paginasVisiveis(pagina, totalPaginas).map((item, indice) =>
          item === "…" ? (
            <li key={`gap-${indice}`} aria-hidden="true" className="w-6 text-center text-ink-3">
              …
            </li>
          ) : (
            <li key={item}>
              <Link
                href={href(item)}
                aria-label={`Página ${item}`}
                aria-current={item === pagina ? "page" : undefined}
                className={cn(BOTAO, NUMERO, item === pagina ? ATUAL : cn(NORMAL, LINK))}
              >
                {item}
              </Link>
            </li>
          ),
        )}
        <li>
          {temProxima ? (
            <Link href={href(pagina + 1)} rel="next" className={cn(BOTAO, NORMAL, LINK, "pr-2.5 pl-3.5")}>
              Próxima
              <Icon name="chev" size={16} />
            </Link>
          ) : (
            <span aria-disabled="true" className={cn(BOTAO, NORMAL, "pr-2.5 pl-3.5 opacity-50")}>
              Próxima
              <Icon name="chev" size={16} />
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}
