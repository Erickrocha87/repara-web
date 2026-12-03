import Link from "next/link";

import type { Categoria, PaginaOcorrencias } from "@/server/painel/dominio";
import { EmptyState } from "@/ui/States";

import { OcorrenciaCard } from "./OcorrenciaCard";
import { AcoesOcorrencia } from "./ocorrencia/AcoesOcorrencia";
import { AvisosOcorrencias } from "./ocorrencia/AvisosOcorrencias";
import { MAX_PAGINAS_OCORRENCIAS, TAMANHO_PAGINA_OCORRENCIAS } from "./parametros";

/** What the per-occurrence actions need from the demanda (T13). Absent: no actions are shown. */
export type ContextoAcoesOcorrencia = {
  /** Concurrency token of the demanda; never rendered as text. */
  versao: string;
  encerrada: boolean;
  totalOcorrencias: number;
  categoriaAtualId: number;
  /** Empty when the repository could not list them: "Corrigir categoria" is then disabled. */
  categorias: readonly Categoria[];
  /** Id of the header's "Demanda encerrada." notice. */
  descritoPor?: string;
};

/**
 * Occurrences of the demanda, newest first as the repository gave them (spec AC-18),
 * with "Mostrar mais N ocorrências" as a link (`?mais=` = pages shown): the list stays
 * server-rendered and the state lives in the URL. `scroll={false}` keeps the reading
 * position. The URL carries only the page count.
 *
 * With `acoes` each card also gets "Separar em nova demanda" and "Corrigir categoria" (T13);
 * their success notice is shown by `AvisosOcorrencias` around the list, since the card may leave it
 * (it stays when a category correction answers `reavaliacao: false`).
 */
export function ListaOcorrencias({
  demandaId,
  pagina,
  paginasVisiveis,
  acoes,
}: {
  demandaId: number;
  pagina: PaginaOcorrencias;
  paginasVisiveis: number;
  acoes?: ContextoAcoesOcorrencia;
}) {
  const restantes = Math.max(0, pagina.total - pagina.itens.length);
  const proximas = Math.min(TAMANHO_PAGINA_OCORRENCIAS, restantes);
  const noTeto = paginasVisiveis >= MAX_PAGINAS_OCORRENCIAS;

  return (
    <section aria-labelledby="titulo-ocorrencias" className="flex min-w-0 flex-col gap-3">
      <div className="flex items-baseline gap-2.5">
        <h2 id="titulo-ocorrencias" className="text-[18px] font-extrabold tracking-[-0.02em] text-ink">
          Ocorrências
        </h2>
        <p className="text-[13.5px] text-ink-3">
          {pagina.total === 1 ? "1 relato" : `${pagina.total} relatos`}, mais recentes primeiro
        </p>
      </div>

      <AvisosOcorrencias>
        {pagina.itens.length === 0 ? (
          <EmptyState title="Nenhuma ocorrência para mostrar." />
        ) : (
          <>
            <ul className="flex flex-col gap-3">
              {pagina.itens.map((ocorrencia) => (
                <li key={ocorrencia.id}>
                  <OcorrenciaCard
                    ocorrencia={ocorrencia}
                    acoes={
                      acoes === undefined ? undefined : (
                        <AcoesOcorrencia
                          demandaId={demandaId}
                          ocorrenciaId={ocorrencia.id}
                          versao={acoes.versao}
                          encerrada={acoes.encerrada}
                          unica={acoes.totalOcorrencias < 2}
                          categoriaAtualId={acoes.categoriaAtualId}
                          categorias={acoes.categorias}
                          descritoPor={acoes.descritoPor}
                        />
                      )
                    }
                  />
                </li>
              ))}
            </ul>

            {restantes > 0 && !noTeto ? (
              <Link
                href={`/demandas/${demandaId}?mais=${paginasVisiveis + 1}`}
                scroll={false}
                prefetch={false}
                className="inline-flex min-h-[42px] items-center self-start rounded-11 bg-white px-4 text-[14.5px] font-bold text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-canvas"
              >
                {proximas === 1 ? "Mostrar mais 1 ocorrência" : `Mostrar mais ${proximas} ocorrências`}
              </Link>
            ) : null}
            {restantes > 0 && noTeto ? (
              <p className="text-[14px] text-ink-2">
                Mostrando as {pagina.itens.length} ocorrências mais recentes de {pagina.total}.
              </p>
            ) : null}
          </>
        )}
      </AvisosOcorrencias>
    </section>
  );
}
