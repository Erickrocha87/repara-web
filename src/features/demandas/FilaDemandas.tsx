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
  TAMANHO_PAGINA,
  temCodigoNaUrl,
  temFiltros,
  type ParametrosBrutos,
} from "./parametros";
import { TabelaFila } from "./TabelaFila";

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
    <main className="flex flex-col gap-4 px-10 pt-7 pb-10">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">Fila de demandas</h1>
          <p className="text-[15px] text-ink-2">
            {parametros.aba === "abertas"
              ? "Mais relatos primeiro. Em empate, a mais antiga vem antes."
              : "Encerradas mais recentemente primeiro."}
          </p>
        </div>
        {/* Address search exists only where the repository has address data (B9). */}
        <BuscaDemanda parametros={parametros} buscaPorEndereco={repositorio.suportaBairro} />
      </div>

      {fila.ok ? (
        <>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <AbasSituacao parametros={parametros} totais={fila.valor.totaisPorAba} />
            <span aria-hidden="true" className="mx-1 h-7 w-px bg-line-2" />
            <FiltrosFila
              parametros={parametros}
              categorias={listaDeCategorias}
              suportaBairro={repositorio.suportaBairro}
            />
          </div>
          {categorias.ok ? null : (
            <p role="status" className="text-[13.5px] text-ink-2">
              O filtro por categoria está indisponível agora
              {bruto.categoria === undefined ? "" : " e a categoria da URL não foi aplicada"}.
            </p>
          )}
          {fila.valor.itens.length > 0 ? (
            <>
              <p className="sr-only">
                {fila.valor.total} {fila.valor.total === 1 ? "demanda" : "demandas"}
              </p>
              <TabelaFila
                itens={fila.valor.itens}
                inicio={(parametros.pagina - 1) * TAMANHO_PAGINA}
                agora={agora}
              />
              <Paginacao parametros={parametros} total={fila.valor.total} tamanho={TAMANHO_PAGINA} />
            </>
          ) : fila.valor.total > 0 ? (
            <EmptyState
              title="Esta página não tem demandas."
              action={
                <Link
                  href={hrefDaFila(parametros, { pagina: 1 })}
                  className="text-[14.5px] font-bold text-brand underline"
                >
                  Voltar à primeira página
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
                  className="text-[14.5px] font-bold text-brand underline"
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
