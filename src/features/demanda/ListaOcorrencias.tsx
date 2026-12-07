import { NavegacaoDePaginas } from "@/features/demandas/Paginacao";
import type { Categoria, PaginaOcorrencias } from "@/server/painel/dominio";
import { EmptyState } from "@/ui/States";

import { OcorrenciaCard } from "./OcorrenciaCard";
import { AcoesOcorrencia } from "./ocorrencia/AcoesOcorrencia";
import { AvisosOcorrencias } from "./ocorrencia/AvisosOcorrencias";
import { TamanhoDasOcorrencias } from "./TamanhoDasOcorrencias";
import { hrefDasOcorrencias, OPCOES_TAMANHO_OCORRENCIAS, TAMANHO_PAGINA_OCORRENCIAS } from "./parametros";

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
 * Occurrences of the demanda, newest first as the repository gave them (spec AC-18), 10 per
 * page by default ("Exibir [10|25|50] por página", `?tamanho=`) with numbered pages under the list (owner, 2026-12-04: "Mostrar mais" made the page grow
 * without end). The list stays server-rendered and the page lives in the URL (`?pagina=N`); the
 * links land on the list (`#ocorrencias`), not on the top of the page.
 *
 * With `acoes` each card also gets "Separar em nova demanda" and "Corrigir categoria" (T13);
 * their success notice is shown by `AvisosOcorrencias` around the list, since the card may leave it
 * (it stays when a category correction answers `reavaliacao: false`).
 */
export function ListaOcorrencias({
  demandaId,
  pagina,
  numeroPagina = 1,
  tamanho = TAMANHO_PAGINA_OCORRENCIAS,
  acoes,
}: {
  demandaId: number;
  pagina: PaginaOcorrencias;
  /** Page shown, from 1. */
  numeroPagina?: number;
  /** Occurrences per page. */
  tamanho?: number;
  acoes?: ContextoAcoesOcorrencia;
}) {
  const totalPaginas = Math.max(1, Math.ceil(pagina.total / tamanho));
  const primeiro = (numeroPagina - 1) * tamanho + 1;
  const ultimo = primeiro + pagina.itens.length - 1;

  return (
    <section id="ocorrencias" aria-labelledby="titulo-ocorrencias" className="flex min-w-0 scroll-mt-20 flex-col gap-3.5">
      <div className="flex items-baseline gap-2.5">
        <h2 id="titulo-ocorrencias" className="text-[19px] font-extrabold tracking-[-0.02em] text-ink">
          Ocorrências
        </h2>
        <p className="text-[14px] text-ink-3">
          {pagina.total === 1 ? "1 relato" : `${pagina.total} relatos`}, mais recentes primeiro
        </p>
      </div>

      <AvisosOcorrencias>
        {pagina.itens.length === 0 ? (
          <EmptyState title="Nenhuma ocorrência para mostrar." />
        ) : (
          <>
            <ul className="flex flex-col gap-3.5">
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

            {/* Hidden only when every occurrence fits in the smallest size (the selector would change nothing). */}
            {pagina.total > OPCOES_TAMANHO_OCORRENCIAS[0] ? (
              <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pt-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <TamanhoDasOcorrencias demandaId={demandaId} tamanho={tamanho} />
                  <p className="text-[14.5px] text-ink-2 tabular-nums">
                    <b className="font-bold text-ink">
                      {primeiro}–{ultimo}
                    </b>{" "}
                    de {pagina.total}
                  </p>
                </div>
                {totalPaginas > 1 ? (
                  <NavegacaoDePaginas
                    pagina={numeroPagina}
                    totalPaginas={totalPaginas}
                    href={(numero) => hrefDasOcorrencias(demandaId, numero, tamanho)}
                  />
                ) : null}
              </div>
            ) : null}
          </>
        )}
      </AvisosOcorrencias>
    </section>
  );
}
