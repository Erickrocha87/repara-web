import { ErroDaFila } from "@/features/demandas/ErroDaFila";
import { sessaoOuTela } from "@/features/shell/sessao-ou-tela";
import { diasEmAberto } from "@/lib/format/dias";
import { mensagemDaFalha } from "@/server/api/falhas";

import { fonteDeTiles } from "./fonte-de-tiles";
import { PainelDoMapa } from "./PainelDoMapa";
import type { DemandaDoMapa } from "./tipos";

/**
 * Mapa de demandas (design board "Mapa", proposta A): the open demandas on a map, with the queue's
 * category and status filters and a side list of the demandas in view, each with its number to
 * copy. Server Component behind Suspense (`cacheComponents`). It calls the DAL itself
 * (`sessaoOuTela`). Positions are the backend's privacy-grid nodes (about 55 m), never a citizen's
 * point. The MapTiler key (optional) is public by nature: the browser requests the tiles with it.
 */
export async function MapaDemandas() {
  const resultado = await sessaoOuTela();
  if (!resultado.ok) return resultado.tela;
  const { repositorio } = resultado.sessao;

  const mapa = await repositorio.mapa();
  // Read after the awaits above (request-time work), so it is allowed under `cacheComponents`.
  const agora = new Date();

  return (
    <main className="flex h-[calc(100dvh-var(--altura-banner,0px)-4rem)] min-h-[640px] flex-col">
      {mapa.ok ? (
        <PainelDoMapa
          demandas={mapa.valor.itens.map(
            (d): DemandaDoMapa => ({
              id: d.id,
              categoria: { id: d.categoria.id, codigo: d.categoria.codigo, nome: d.categoria.nome },
              status: d.status,
              relatos: d.relatos,
              posicaoFila: d.posicaoFila,
              latitude: d.posicao.latitude,
              longitude: d.posicao.longitude,
              dias: diasEmAberto(d.criadoEm, agora),
              ...(d.numeroProtocolo === undefined ? {} : { numeroProtocolo: d.numeroProtocolo }),
            }),
          )}
          truncado={mapa.valor.truncado}
          tiles={fonteDeTiles()}
        />
      ) : (
        <div className="flex flex-col gap-6 p-10">
          <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.03em] text-ink">Mapa de demandas</h1>
          <ErroDaFila
            mensagem={mensagemDaFalha(mapa.falha)}
            reentrar={mapa.falha.tipo === "naoAutenticado"}
          />
        </div>
      )}
    </main>
  );
}
