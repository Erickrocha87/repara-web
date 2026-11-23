import Link from "next/link";
import { notFound } from "next/navigation";

import { ErroDaDemanda } from "@/features/demanda/ErroDaDemanda";
import { lerIdDemanda } from "@/features/demanda/parametros";
import { sessaoOuTela } from "@/features/shell/sessao-ou-tela";
import { diasEmAberto } from "@/lib/format/dias";
import { mensagemDaFalha } from "@/server/api/falhas";
import { cn } from "@/ui/cn";
import { EmptyState } from "@/ui/States";

import { NovaOcorrencia } from "./NovaOcorrencia";
import { PainelDeRevisao, type CandidataDaTela } from "./PainelDeRevisao";

const LINK_NAV = "rounded-10 border border-line-2 bg-white px-4 py-2.5 text-[14.5px] font-bold";

/** Epoch milliseconds of an ISO instant; an unreadable one sorts last. */
function instante(iso: string): number {
  const valor = Date.parse(iso);
  return Number.isNaN(valor) ? Number.POSITIVE_INFINITY : valor;
}

/**
 * Review of one occurrence waiting in `EM_REVISAO` (spec T14, AC-25 to AC-27). Server Component
 * mounted by both pages behind Suspense (`cacheComponents`): `/revisao` opens the first item (the
 * oldest, A13) and `/revisao/{ocorrenciaId}` a given one; `params` arrives as a promise. It calls
 * the DAL itself (`sessaoOuTela`): a layout is not re-rendered on client navigations.
 *
 * Order matters: the session check first, then the id. An id that is not a plain positive integer
 * is `not-found`; an id the queue does not hold (decided by someone else meanwhile) says so and
 * links back to the queue. The queue is the repository's own, oldest first: "i de N" and the
 * Anterior/Próxima links follow it (the port has no pagination of the queue: it returns all).
 * A backend 401 shows "Entrar novamente"; other failures show app-owned text. A repository that
 * throws goes to `error.tsx`.
 *
 * Only display data goes to the Client Component (`PainelDeRevisao`): the candidates sorted by
 * `scoreFinal` (highest first), their days open and the next href. No token or repository.
 */
export async function DetalheRevisao({
  params,
}: {
  params?: Promise<{ ocorrenciaId: string }>;
}) {
  const resultado = await sessaoOuTela();
  if (!resultado.ok) return resultado.tela;
  const { repositorio } = resultado.sessao;

  let idPedido: number | undefined;
  if (params !== undefined) {
    const { ocorrenciaId } = await params;
    idPedido = lerIdDemanda(ocorrenciaId);
    if (idPedido === undefined) notFound();
  }

  const fila = await repositorio.revisoes();
  if (!fila.ok) {
    return (
      <main className="flex flex-col gap-6 p-8">
        <ErroDaDemanda
          titulo="Não foi possível carregar a revisão."
          mensagem={mensagemDaFalha(fila.falha)}
          reentrar={fila.falha.tipo === "naoAutenticado"}
        />
      </main>
    );
  }

  // The port documents "oldest first" (A13) but nothing enforces it: sort here so "i de N",
  // Anterior and Próxima never depend on the repository's order (ties by id).
  const itens = [...fila.valor].sort(
    (a, b) =>
      instante(a.ocorrencia.criadoEm) - instante(b.ocorrencia.criadoEm) ||
      a.ocorrencia.id - b.ocorrencia.id,
  );
  if (itens.length === 0) {
    return (
      <main className="flex flex-col gap-6 p-8">
        <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">
          Revisão de agrupamento
        </h1>
        <EmptyState
          title="Nenhuma ocorrência em revisão."
          action={
            <Link href="/demandas" className="text-[14.5px] font-bold text-brand underline">
              Ir para a fila de demandas
            </Link>
          }
        />
      </main>
    );
  }

  const indice = idPedido === undefined ? 0 : itens.findIndex((i) => i.ocorrencia.id === idPedido);
  const item = itens[indice];
  if (item === undefined) {
    return (
      <main className="flex flex-col gap-6 p-8">
        <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">
          Revisão de agrupamento
        </h1>
        <EmptyState
          title="Esta ocorrência não está mais em revisão."
          description="Outra pessoa pode ter decidido."
          action={
            <Link href="/revisao" className="text-[14.5px] font-bold text-brand underline">
              Voltar à fila de revisão
            </Link>
          }
        />
      </main>
    );
  }

  const anterior = itens[indice - 1];
  const proximo = itens[indice + 1];
  // Where to go once this item is decided (AC-27): the next one; for the last item, the nearest
  // remaining one (the previous), not silently the first; with no other item, the queue root,
  // which shows the empty state.
  const destinoAposDecidir =
    proximo !== undefined
      ? `/revisao/${proximo.ocorrencia.id}`
      : anterior !== undefined
        ? `/revisao/${anterior.ocorrencia.id}`
        : "/revisao";
  // Read after the awaits above (request-time work), so it is allowed under `cacheComponents`.
  const agora = new Date();
  const candidatas: CandidataDaTela[] = [...item.candidatas]
    .sort((a, b) => b.scoreFinal - a.scoreFinal || a.demanda.id - b.demanda.id)
    .map((candidata) => ({
      candidata,
      dias: diasEmAberto(candidata.demanda.criadoEm, agora),
    }));

  return (
    <main className="flex flex-col gap-6 p-8">
      <header className="flex flex-col gap-4">
        <nav aria-label="Trilha">
          <ol className="flex items-center gap-2 text-[14px] text-ink-3">
            <li aria-current="page" className="text-ink-2">
              Revisão de agrupamento
            </li>
          </ol>
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">
            Revisão de agrupamento
          </h1>
          <nav aria-label="Fila de revisão" className="flex items-center gap-4">
            {anterior === undefined ? (
              <span aria-disabled="true" className={cn(LINK_NAV, "opacity-50")}>
                Anterior
              </span>
            ) : (
              <Link
                href={`/revisao/${anterior.ocorrencia.id}`}
                prefetch={false}
                rel="prev"
                className={LINK_NAV}
              >
                Anterior
              </Link>
            )}
            <p className="text-[14.5px] tabular-nums text-ink-2">
              Ocorrência {indice + 1} de {itens.length}
            </p>
            {proximo === undefined ? (
              <span aria-disabled="true" className={cn(LINK_NAV, "opacity-50")}>
                Próxima
              </span>
            ) : (
              <Link
                href={`/revisao/${proximo.ocorrencia.id}`}
                prefetch={false}
                rel="next"
                className={LINK_NAV}
              >
                Próxima
              </Link>
            )}
          </nav>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <NovaOcorrencia ocorrencia={item.ocorrencia} />
        <PainelDeRevisao
          key={item.ocorrencia.id}
          ocorrenciaId={item.ocorrencia.id}
          candidatas={candidatas}
          proximoHref={destinoAposDecidir}
        />
      </div>
    </main>
  );
}
