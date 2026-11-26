import { notFound } from "next/navigation";

import { sessaoOuTela } from "@/features/shell/sessao-ou-tela";
import { mensagemDaFalha } from "@/server/api/falhas";

import { CabecalhoDemanda, estaEncerrada, ID_AVISO_ENCERRADA } from "./CabecalhoDemanda";
import { CicloDeVida, HistoricoSituacao, RaioAgrupamento } from "./ColunaLateral";
import { ErroDaDemanda } from "./ErroDaDemanda";
import { ListaOcorrencias } from "./ListaOcorrencias";
import {
  lerIdDemanda,
  lerPaginasVisiveis,
  TAMANHO_PAGINA_OCORRENCIAS,
} from "./parametros";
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
 * header's `acoes` slot, with T12 ("Unir"); T13 (Separar, Corrigir categoria) acts per
 * occurrence, inside each card of the list.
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
  const { repositorio } = resultado.sessao;

  const { id: idBruto } = await params;
  const id = lerIdDemanda(idBruto);
  if (id === undefined) notFound();

  const { mais } = await searchParams;
  const paginasVisiveis = lerPaginasVisiveis(mais);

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

  const ocorrencias = await repositorio.ocorrencias(id, {
    pagina: 1,
    tamanho: TAMANHO_PAGINA_OCORRENCIAS * paginasVisiveis,
  });
  // The category list serves "Corrigir categoria" only. A failure does not break the page: the
  // list is empty and that action says it is unavailable (the server re-validates the category).
  const categorias = await repositorio.categorias();
  // Read after the awaits above (request-time work), so it is allowed under `cacheComponents`.
  const agora = new Date();

  return (
    <main className="flex flex-col gap-6 p-8">
      <CabecalhoDemanda
        demanda={demanda.valor}
        agora={agora}
        acoes={
          <>
            <UnirDemandas
              demandaId={demanda.valor.id}
              relatos={demanda.valor.relatos}
              versao={demanda.valor.versao}
              encerrada={estaEncerrada(demanda.valor)}
              descritoPor={ID_AVISO_ENCERRADA}
              buscaPorEndereco={repositorio.suportaBairro}
            />
            <AlterarSituacao
              demandaId={demanda.valor.id}
              status={demanda.valor.status}
              numeroProtocolo={demanda.valor.numeroProtocolo}
              versao={demanda.valor.versao}
              transicoes={demanda.valor.transicoesPermitidas}
              encerrada={estaEncerrada(demanda.valor)}
              descritoPor={ID_AVISO_ENCERRADA}
            />
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        {ocorrencias.ok ? (
          <ListaOcorrencias
            demandaId={id}
            pagina={ocorrencias.valor}
            paginasVisiveis={paginasVisiveis}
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

        <aside aria-label="Resumo da demanda" className="flex flex-col gap-4">
          <CicloDeVida status={demanda.valor.status} />
          <HistoricoSituacao historico={demanda.valor.historico} />
          <RaioAgrupamento metros={demanda.valor.raioAgrupamentoMetros} />
        </aside>
      </div>
    </main>
  );
}
