import { notFound } from "next/navigation";

import { fonteDeTiles } from "@/features/mapa/fonte-de-tiles";
import { sessaoOuTela } from "@/features/shell/sessao-ou-tela";
import { formatarDiaMes } from "@/lib/format/datas";
import type { DemandaDetalhe as Detalhe } from "@/server/painel/dominio";
import { mensagemDaFalha } from "@/server/api/falhas";
import { ehAdministrador } from "@/server/session/dal";

import { CabecalhoDemanda, estaEncerrada, ID_AVISO_ENCERRADA } from "./CabecalhoDemanda";
import { CicloDeVida, HistoricoSituacao, RaioAgrupamento, UnioesDemanda } from "./ColunaLateral";
import { ErroDaDemanda } from "./ErroDaDemanda";
import { MiniMapa } from "./MiniMapa";
import { ListaOcorrencias } from "./ListaOcorrencias";
import { lerIdDemanda, lerPaginaOcorrencias, lerTamanhoOcorrencias } from "./parametros";
import { AlterarSituacao } from "./situacao/AlterarSituacao";
import { UnirDemandas } from "./unir/UnirDemandas";

/**
 * Demanda detail, read only (spec T10, AC-17 to AC-20). Server Component mounted by the
 * page behind Suspense (`cacheComponents`); `params` and `searchParams` arrive as
 * promises. It calls the DAL itself (`sessaoOuTela`): a layout is not re-rendered on
 * client navigations. Data comes only from the repository of the session.
 *
 * Order matters: the session check first, then the id. An invalid id (not a plain
 * positive integer) and an id the repository does not know (`naoEncontrado`, or
 * `requisicaoInvalida` for the id) both end in `not-found.tsx`, so nothing tells them
 * apart. A backend 401 shows "Entrar novamente"; other failures show app-owned text. A
 * repository that throws goes to `error.tsx`.
 *
 * Actions: `demanda.versao` (optimistic-concurrency token) and `transicoesPermitidas` are
 * passed as props to the action components, never rendered as text; each action sends
 * `versao` back and the server compares it. T11 ("Alterar situação") is mounted in the
 * header's `acoes` slot, with T12 ("Unir", administrators only, WD6 AC-5; the action checks
 * the role again); T13 (Separar, Corrigir categoria) acts per occurrence, inside each card of
 * the list.
 */
export async function DetalheDemanda({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const resultado = await sessaoOuTela();
  if (!resultado.ok) return resultado.tela;
  const { gestor, repositorio } = resultado.sessao;

  const { id: idBruto } = await params;
  const id = lerIdDemanda(idBruto);
  if (id === undefined) notFound();

  const { pagina: paginaBruta, tamanho: tamanhoBruto, acao } = await searchParams;
  const paginaPedida = lerPaginaOcorrencias(paginaBruta);
  const tamanho = lerTamanhoOcorrencias(tamanhoBruto);

  const demanda = await repositorio.demanda(id);
  if (!demanda.ok) {
    if (demanda.falha.tipo === "naoEncontrado" || demanda.falha.tipo === "requisicaoInvalida") {
      notFound();
    }
    return (
      <main className="flex flex-col gap-6 p-8">
        <ErroDaDemanda
          titulo="Não foi possível carregar a demanda."
          mensagem={mensagemDaFalha(demanda.falha)}
          reentrar={demanda.falha.tipo === "naoAutenticado"}
        />
      </main>
    );
  }

  let paginaOcorrencias = paginaPedida;
  let ocorrencias = await repositorio.ocorrencias(id, {
    pagina: paginaOcorrencias,
    tamanho,
  });
  // A page past the end (an old link, or a split emptied the last page): the last page instead.
  if (ocorrencias.ok && ocorrencias.valor.itens.length === 0 && ocorrencias.valor.total > 0 && paginaPedida > 1) {
    paginaOcorrencias = Math.ceil(ocorrencias.valor.total / tamanho);
    ocorrencias = await repositorio.ocorrencias(id, {
      pagina: paginaOcorrencias,
      tamanho,
    });
  }
  // The category list serves "Corrigir categoria" only. A failure does not break the page: the
  // list is empty and that action says it is unavailable (the server re-validates the category).
  const categorias = await repositorio.categorias();
  // Read after the awaits above (request-time work), so it is allowed under `cacheComponents`.
  const agora = new Date();
  const tiles = fonteDeTiles();

  return (
    <main className="flex flex-col gap-5 px-9 pt-7 pb-8">
      <CabecalhoDemanda
        demanda={demanda.valor}
        agora={agora}
        acoes={
          <>
            {ehAdministrador(gestor) ? (
              <UnirDemandas
                demandaId={demanda.valor.id}
                relatos={demanda.valor.relatos}
                status={demanda.valor.status}
                numeroProtocolo={demanda.valor.numeroProtocolo}
                versao={demanda.valor.versao}
                encerrada={estaEncerrada(demanda.valor)}
                descritoPor={ID_AVISO_ENCERRADA}
                buscaPorEndereco={repositorio.suportaBairro}
                categoriaCodigo={demanda.valor.categoria.codigo}
              />
            ) : null}
            <AlterarSituacao
              demandaId={demanda.valor.id}
              status={demanda.valor.status}
              numeroProtocolo={demanda.valor.numeroProtocolo}
              versao={demanda.valor.versao}
              transicoes={demanda.valor.transicoesPermitidas}
              encerrada={estaEncerrada(demanda.valor)}
              descritoPor={ID_AVISO_ENCERRADA}
              abrirAoCarregar={acao === "situacao"}
            />
          </>
        }
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        {ocorrencias.ok ? (
          <ListaOcorrencias
            demandaId={id}
            pagina={ocorrencias.valor}
            numeroPagina={paginaOcorrencias}
            tamanho={tamanho}
            acoes={{
              versao: demanda.valor.versao,
              encerrada: estaEncerrada(demanda.valor),
              totalOcorrencias: demanda.valor.totalOcorrencias,
              categoriaAtualId: demanda.valor.categoria.id,
              categorias: categorias.ok ? categorias.valor : [],
              descritoPor: ID_AVISO_ENCERRADA,
            }}
          />
        ) : (
          <ErroDaDemanda
            titulo="Não foi possível carregar as ocorrências."
            mensagem={mensagemDaFalha(ocorrencias.falha)}
            reentrar={ocorrencias.falha.tipo === "naoAutenticado"}
          />
        )}

        <aside aria-label="Resumo da demanda" className="flex flex-col gap-3.5">
          <RaioAgrupamento
            metros={demanda.valor.raioAgrupamentoMetros}
            coordenadas={demanda.valor.posicao}
            endereco={demanda.valor.endereco}
            bairro={demanda.valor.bairro}
            tiles={tiles}
            mapa={
              demanda.valor.posicao === undefined ? undefined : (
                <MiniMapa
                  latitude={demanda.valor.posicao.latitude}
                  longitude={demanda.valor.posicao.longitude}
                  raioMetros={demanda.valor.raioAgrupamentoMetros}
                  categoriaCodigo={demanda.valor.categoria.codigo}
                  tiles={tiles}
                />
              )
            }
          />
          <CicloDeVida status={demanda.valor.status} desde={desdeDoStatus(demanda.valor)} />
          <HistoricoSituacao historico={demanda.valor.historico} />
          <UnioesDemanda unioes={demanda.valor.unioes} />
        </aside>
      </div>
    </main>
  );
}

/** Day and month the current status began: its latest history event, else the creation. */
function desdeDoStatus(demanda: Detalhe): string | undefined {
  const evento = [...demanda.historico].reverse().find((e) => e.status === demanda.status);
  return formatarDiaMes(evento?.em ?? demanda.criadoEm);
}
