import Link from "next/link";

import { cn } from "@/ui/cn";

import { hrefDaFila, ultimaPaginaPermitida, type ParametrosFila } from "./parametros";

const BASE = "rounded-10 border border-line-2 bg-white px-4 py-2.5 text-[14.5px] font-bold";

/**
 * "Anterior" / "Próxima" (spec A8: 50 per page). Hidden when everything fits on one
 * page. An unavailable direction stays visible but is not a link. Pages past the
 * backend's offset limit are not offered, and a note says so.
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
  const paginasDoTotal = Math.max(1, Math.ceil(total / tamanho));
  const totalPaginas = Math.min(paginasDoTotal, ultimaPaginaPermitida(tamanho));
  if (totalPaginas === 1) return null;
  const { pagina } = parametros;
  const temAnterior = pagina > 1;
  const temProxima = pagina < totalPaginas;
  return (
    <nav aria-label="Paginação" className="flex items-center justify-between">
      {temAnterior ? (
        <Link href={hrefDaFila(parametros, { pagina: pagina - 1 })} rel="prev" className={BASE}>
          Anterior
        </Link>
      ) : (
        <span aria-disabled="true" className={cn(BASE, "opacity-50")}>
          Anterior
        </span>
      )}
      <div className="flex flex-col items-center gap-1 text-center">
        <p className="text-[14.5px] text-ink-2">
          Página {pagina} de {totalPaginas}
        </p>
        {paginasDoTotal > totalPaginas ? (
          <p className="text-[13.5px] text-ink-3">
            A fila mostra até {totalPaginas * tamanho} demandas. Use os filtros ou a busca para
            ver as demais.
          </p>
        ) : null}
      </div>
      {temProxima ? (
        <Link href={hrefDaFila(parametros, { pagina: pagina + 1 })} rel="next" className={BASE}>
          Próxima
        </Link>
      ) : (
        <span aria-disabled="true" className={cn(BASE, "opacity-50")}>
          Próxima
        </span>
      )}
    </nav>
  );
}
