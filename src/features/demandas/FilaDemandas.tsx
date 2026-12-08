import Link from "next/link";
import { redirect } from "next/navigation";

import { sessaoOuTela } from "@/features/shell/sessao-ou-tela";
import { falhou, mensagemDaFalha, type Resultado } from "@/server/api/falhas";
import type { PaginaFila } from "@/server/painel/dominio";
import { EmptyState } from "@/ui/States";

import { AbasSituacao } from "./AbasSituacao";
import { BuscaDemanda } from "./BuscaDemanda";
import { ErroDaFila } from "./ErroDaFila";
import { FiltrosFila } from "./FiltrosFila";
import { Paginacao } from "./Paginacao";
import {
  hrefDaFila,
  lerParametrosFila,
  paraFiltro,
  tamanhoDaPagina,
  temCodigoNaUrl,
  temFiltros,
  type ParametrosBrutos,
  type ParametrosFila,
} from "./parametros";
import { TabelaFila } from "./TabelaFila";

function soBuscaAtiva(p: ParametrosFila): boolean {
  return p.situacao === undefined && p.categoria === undefined && p.bairro === undefined;
}

/** Secondary button look (design `.btn-s`) for the links of the empty states. */
const BOTAO_LINK =
  "inline-flex min-h-11 items-center justify-center rounded-10 bg-white px-[18px] text-[15px] font-bold text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-hover hover:shadow-[inset_0_0_0_1px_var(--color-ctl)]";

/**
 * Fila de demandas (RF21, spec AC-13 to AC-16). Server Component: the page mounts it
 * behind Suspense (`cacheComponents`) and passes `searchParams` as a promise, so
 * nothing request-time is read outside the boundary. It calls the DAL itself
 * (`sessaoOuTela`): the layout is not re-rendered on client navigations, so it is
 * never the only check. Data comes only from the repository of the session
 * (`sessao.repositorio`); the order is the repository's (AC-14).
 *
 * A repository that throws goes to `error.tsx`; a typed failure shows the error state
 * with app-owned text (never the server's).
 */
export async function FilaDemandas({ searchParams }: { searchParams: Promise<ParametrosBrutos> }) {
  const resultado = await sessaoOuTela();
  if (!resultado.ok) return resultado.tela;
  const { repositorio } = resultado.sessao;

  const bruto = await searchParams;
  // A tracking code in the address is removed from it, not only ignored (A-15). Done before
  // any data call; the categoria is kept by shape (the next load checks it against the list).
  if (temCodigoNaUrl(bruto)) {
    redirect(
      hrefDaFila(lerParametrosFila(bruto, { suportaBairro: repositorio.suportaBairro })),
    );
  }
  const categorias = await repositorio.categorias();
  const listaDeCategorias = categorias.ok ? categorias.valor : [];
  const parametros = lerParametrosFila(bruto, {
    suportaBairro: repositorio.suportaBairro,
    categoriaIds: listaDeCategorias.map((categoria) => categoria.id),
  });
  // A backend refusal of the session (401) on either call ends in the "entrar
  // novamente" state; the queue call is skipped, it would be refused too.
  const fila: Resultado<PaginaFila> =
    !categorias.ok && categorias.falha.tipo === "naoAutenticado"
      ? falhou(categorias.falha)
      : await repositorio.fila(paraFiltro(parametros));
  // Read after the awaits above (request-time work), so it is allowed under `cacheComponents`.
  const agora = new Date();

  return (
    <main className="flex flex-col gap-[18px] px-9 pt-7 pb-8">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-[1_1_360px] flex-col gap-1">
          <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.03em] text-balance text-ink">
            Fila de demandas
          </h1>
          <p className="text-[15.5px] leading-[1.5] text-ink-2">
            {parametros.aba === "abertas"
              ? "Mais relatos primeiro. Em empate, a mais antiga vem antes."
              : "Encerradas mais recentemente primeiro."}
          </p>
        </div>
        {/* Address search exists only where the repository has address data (B9). */}
        {/* The queue search matches the approximate address in both modes (backend since 2026-12-04). */}
        <BuscaDemanda parametros={parametros} buscaPorEndereco />
      </div>

      {fila.ok ? (
        <>
          <div className="flex flex-wrap items-center gap-2.5">
            <AbasSituacao parametros={parametros} totais={fila.valor.totaisPorAba} />
            <span aria-hidden="true" className="mx-1 h-[26px] w-px flex-none bg-line-2" />
            <FiltrosFila
              parametros={parametros}
              categorias={listaDeCategorias}
              suportaBairro={repositorio.suportaBairro}
            />
          </div>
          {categorias.ok ? null : (
            <p role="status" className="text-[14px] text-ink-2">
              O filtro por categoria está indisponível agora
              {bruto.categoria === undefined ? "" : " e a categoria da URL não foi aplicada"}.
            </p>
          )}
          {fila.valor.itens.length > 0 ? (
            <>
              <p className="sr-only">
                {fila.valor.total} {fila.valor.total === 1 ? "demanda" : "demandas"}
              </p>
              {/* A real border, not an inset shadow: the hovered row's cells painted over the
                  shadow, so the box seemed to vanish around them (owner, 2026-12-07). */}
              <div className="flex flex-col overflow-hidden rounded-14 border border-line bg-white">
                <TabelaFila
                  itens={fila.valor.itens}
                  inicio={(parametros.pagina - 1) * tamanhoDaPagina(parametros)}
                  agora={agora}
                  posicaoOrdinal={parametros.aba === "abertas" && !temFiltros(parametros)}
                />
                <Paginacao
                  parametros={parametros}
                  total={fila.valor.total}
                  tamanho={tamanhoDaPagina(parametros)}
                />
              </div>
            </>
          ) : fila.valor.total > 0 ? (
            <EmptyState
              title="Esta página não tem demandas."
              action={
                <Link href={hrefDaFila(parametros, { pagina: 1 })} className={BOTAO_LINK}>
                  Voltar à primeira página
                </Link>
              }
            />
          ) : parametros.q !== undefined && soBuscaAtiva(parametros) ? (
            // C7 (approved): only when the search is the single filter, so the heading does not blame
            // the typed text for an empty result that a situação or categoria filter also causes.
            <EmptyState
              icon="search"
              title={
                <>
                  Nenhuma demanda com “<span className="tabular-nums">{parametros.q}</span>”
                </>
              }
              description={
                <>
                  A busca procura no protocolo oficial, no número da demanda e no endereço aproximado.{" "}
                  Para achar pelo relato de um cidadão, use o código de acompanhamento, que começa com{" "}
                  <b>RPR-</b>.
                </>
              }
              action={
                <Link href={hrefDaFila(parametros, { q: undefined, pagina: 1 })} className={BOTAO_LINK}>
                  Limpar busca
                </Link>
              }
            />
          ) : temFiltros(parametros) ? (
            <EmptyState
              title="Nenhuma demanda com estes filtros."
              action={
                <Link
                  href={hrefDaFila(parametros, {
                    situacao: undefined,
                    categoria: undefined,
                    bairro: undefined,
                    q: undefined,
                    pagina: 1,
                  })}
                  className={BOTAO_LINK}
                >
                  Limpar filtros
                </Link>
              }
            />
          ) : (
            <EmptyState
              title={
                parametros.aba === "abertas"
                  ? "Nenhuma demanda não encerrada."
                  : "Nenhuma demanda encerrada."
              }
            />
          )}
        </>
      ) : (
        <ErroDaFila
          mensagem={mensagemDaFalha(fila.falha)}
          reentrar={fila.falha.tipo === "naoAutenticado"}
        />
      )}
    </main>
  );
}
