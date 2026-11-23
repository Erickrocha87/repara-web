import Link from "next/link";

import type { PaginaOcorrencias } from "@/server/painel/dominio";
import { EmptyState } from "@/ui/States";

import { OcorrenciaCard } from "./OcorrenciaCard";
import { MAX_PAGINAS_OCORRENCIAS, TAMANHO_PAGINA_OCORRENCIAS } from "./parametros";

/**
 * Occurrences of the demanda, newest first as the repository gave them (spec AC-18),
 * with "Mostrar mais N ocorrências" as a link (`?mais=` = pages shown): the list stays
 * server-rendered and the state lives in the URL. `scroll={false}` keeps the reading
 * position. The URL carries only the page count.
 */
export function ListaOcorrencias({
  demandaId,
  pagina,
  paginasVisiveis,
}: {
  demandaId: number;
  pagina: PaginaOcorrencias;
  paginasVisiveis: number;
}) {
  const restantes = Math.max(0, pagina.total - pagina.itens.length);
  const proximas = Math.min(TAMANHO_PAGINA_OCORRENCIAS, restantes);
  const noTeto = paginasVisiveis >= MAX_PAGINAS_OCORRENCIAS;

  return (
    <section aria-labelledby="titulo-ocorrencias" className="flex flex-col gap-4">
      <h2 id="titulo-ocorrencias" className="text-[18px] font-extrabold text-ink">
        Ocorrências
      </h2>

      {pagina.itens.length === 0 ? (
        <EmptyState title="Nenhuma ocorrência para mostrar." />
      ) : (
        <>
          <ul className="flex flex-col gap-4">
            {pagina.itens.map((ocorrencia) => (
              <li key={ocorrencia.id}>
                <OcorrenciaCard ocorrencia={ocorrencia} />
              </li>
            ))}
          </ul>

          {restantes > 0 && !noTeto ? (
            <Link
              href={`/demandas/${demandaId}?mais=${paginasVisiveis + 1}`}
              scroll={false}
              prefetch={false}
              className="self-start text-[14.5px] font-bold text-brand underline"
            >
              {proximas === 1 ? "Mostrar mais 1 ocorrência" : `Mostrar mais ${proximas} ocorrências`}
            </Link>
          ) : null}
          {restantes > 0 && noTeto ? (
            <p role="status" className="text-[14px] text-ink-2">
              Mostrando as {pagina.itens.length} ocorrências mais recentes de {pagina.total}.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
