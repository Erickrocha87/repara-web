import Link from "next/link";
import { notFound } from "next/navigation";

import { ErroDaDemanda } from "@/features/demanda/ErroDaDemanda";
import { lerIdDemanda } from "@/features/demanda/parametros";
import { sessaoOuTela } from "@/features/shell/sessao-ou-tela";
import { diasEmAberto } from "@/lib/format/dias";
import { mensagemDaFalha, type PainelFailure } from "@/server/api/falhas";
import { MAX_TAMANHO_PAGINA } from "@/server/painel/dominio";
import { cn } from "@/ui/cn";
import { Icon } from "@/ui/Icon";
import { EmptyState } from "@/ui/States";

import { NovaOcorrencia } from "./NovaOcorrencia";
import { PainelDeRevisao, type CandidataDaTela } from "./PainelDeRevisao";


/** The navigation covers the oldest items of the queue: one list read per render. */
const JANELA_REVISAO = { pagina: 1, tamanho: MAX_TAMANHO_PAGINA };

/** Epoch milliseconds of an ISO instant; an unreadable one sorts last. */
function instante(iso: string): number {
  const valor = Date.parse(iso);
  return Number.isNaN(valor) ? Number.POSITIVE_INFINITY : valor;
}

function TelaDeFalha({ falha }: { falha: PainelFailure }) {
  return (
    <main className="flex flex-col gap-6 p-8">
      <ErroDaDemanda
        titulo="Não foi possível carregar a revisão."
        mensagem={mensagemDaFalha(falha)}
        reentrar={falha.tipo === "naoAutenticado"}
      />
    </main>
  );
}

function TelaSemItem({
  titulo,
  descricao,
  href,
  rotulo,
}: {
  titulo: string;
  descricao?: string;
  href: string;
  rotulo: string;
}) {
  return (
    <main className="flex flex-col gap-6 p-8">
      <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">
        Revisão de agrupamento
      </h1>
      <EmptyState
        title={titulo}
        description={descricao}
        action={
          <Link href={href} className="text-[14.5px] font-bold text-brand underline">
            {rotulo}
          </Link>
        }
      />
    </main>
  );
}

/**
 * Review of one occurrence waiting in `EM_REVISAO` (spec T14, AC-25 to AC-27; WD4). Server
 * Component mounted by both pages behind Suspense (`cacheComponents`): `/revisao` opens the first
 * item (the oldest, A13) and `/revisao/{ocorrenciaId}` a given one; `params` arrives as a promise.
 * It calls the DAL itself (`sessaoOuTela`): a layout is not re-rendered on client navigations.
 *
 * Order matters: the session check first, then the id. An id that is not a plain positive integer
 * is `not-found`. Each render reads the window of the 100 oldest items (position and navigation)
 * and the detail of one occurrence, from which the screen is rendered. An id whose detail is gone
 * (decided by someone else meanwhile) says so and links back to the queue. Inside the window:
 * "i de N" (N is the total) and the Anterior/Próxima links; outside it there is no position.
 * A backend 401 shows "Entrar novamente"; other failures show app-owned text. A repository that
 * throws goes to `error.tsx`.
 *
 * Only display data goes to the Client Component (`PainelDeRevisao`): the round, the candidates
 * sorted by `scoreFinal` (highest first), their days open and the next href. No token, repository,
 * tracking code or citizen text.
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

  // With an id in the URL both reads are independent; without one the detail follows the list.
  const [fila, detalhePedido] = await Promise.all([
    repositorio.revisoes(JANELA_REVISAO),
    idPedido === undefined ? undefined : repositorio.revisao(idPedido),
  ]);
  if (!fila.ok) return <TelaDeFalha falha={fila.falha} />;

  // The port documents "oldest first" (A13) but nothing enforces it: sort here so "i de N",
  // Anterior and Próxima never depend on the repository's order (ties by id).
  const itens = [...fila.valor.itens].sort(
    (a, b) => instante(a.criadoEm) - instante(b.criadoEm) || a.ocorrenciaId - b.ocorrenciaId,
  );
  const primeiro = itens[0];
  if (primeiro === undefined) {
    return (
      <TelaSemItem
        titulo="Nenhuma ocorrência em revisão."
        href="/demandas"
        rotulo="Ir para a fila de demandas"
      />
    );
  }

  const detalhe = detalhePedido ?? (await repositorio.revisao(primeiro.ocorrenciaId));
  if (!detalhe.ok) {
    if (detalhe.falha.tipo !== "naoEncontrado") return <TelaDeFalha falha={detalhe.falha} />;
    return (
      <TelaSemItem
        titulo="Esta ocorrência não está mais em revisão."
        descricao="Outra pessoa pode ter decidido."
        href="/revisao"
        rotulo="Voltar à fila de revisão"
      />
    );
  }
  const item = detalhe.valor;

  // -1: an item beyond the window, opened by URL.
  const indice = itens.findIndex((i) => i.ocorrenciaId === item.ocorrencia.id);
  const anterior = indice < 0 ? undefined : itens[indice - 1];
  const proximo = indice < 0 ? undefined : itens[indice + 1];
  // Where to go once this item is decided (AC-27): the next one; for the last item, the nearest
  // remaining one (the previous), not silently the first; with no other item (or no position),
  // the queue root, which opens the oldest item or shows the empty state.
  const destinoAposDecidir =
    proximo !== undefined
      ? `/revisao/${proximo.ocorrenciaId}`
      : anterior !== undefined
        ? `/revisao/${anterior.ocorrenciaId}`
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
    <main className="flex min-h-screen flex-col gap-6 px-10 pt-7">
      <header className="flex flex-wrap items-center gap-4">
        <div className="flex flex-1 flex-col gap-1">
          <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">
            Revisão de agrupamento
          </h1>
          <p className="text-[15px] text-ink-2">
            {item.candidatas.length === 0
              ? "O sistema não encontrou uma demanda parecida para comparar."
              : "O sistema achou uma demanda parecida, mas sem confiança para agrupar sozinho."}
          </p>
        </div>
        <nav aria-label="Fila de revisão" className="flex items-center gap-3">
          {indice < 0 ? (
            <p className="text-[14px] text-ink-3 tabular-nums">{fila.valor.total} em revisão</p>
          ) : (
            <>
              <p className="sr-only">{`Ocorrência ${indice + 1} de ${fila.valor.total}`}</p>
              <span aria-hidden="true" className="text-[14px] text-ink-3 tabular-nums">
                {indice + 1} de {fila.valor.total}
              </span>
            </>
          )}
          <span className="flex gap-1.5">
            {anterior === undefined ? (
              <span aria-disabled="true" className={cn(BOTAO_NAV, "opacity-50")}>
                <Icon name="back" size={16} />
                <span aria-disabled="true" className="sr-only">
                  Anterior
                </span>
              </span>
            ) : (
              <Link
                href={`/revisao/${anterior.ocorrenciaId}`}
                prefetch={false}
                rel="prev"
                className={cn(BOTAO_NAV, "hover:bg-canvas")}
              >
                <Icon name="back" size={16} />
                <span className="sr-only">Anterior</span>
              </Link>
            )}
            {proximo === undefined ? (
              <span aria-disabled="true" className={cn(BOTAO_NAV, "opacity-50")}>
                <Icon name="chev" size={16} />
                <span aria-disabled="true" className="sr-only">
                  Próxima
                </span>
              </span>
            ) : (
              <Link
                href={`/revisao/${proximo.ocorrenciaId}`}
                prefetch={false}
                rel="next"
                className={cn(BOTAO_NAV, "hover:bg-canvas")}
              >
                <Icon name="chev" size={16} />
                <span className="sr-only">Próxima</span>
              </Link>
            )}
          </span>
        </nav>
      </header>

      <div className="grid flex-1 grid-cols-1 content-start gap-4 lg:grid-cols-2">
        <NovaOcorrencia ocorrencia={item.ocorrencia} />
        <PainelDeRevisao
          key={item.ocorrencia.id}
          ocorrenciaId={item.ocorrencia.id}
          rodada={item.rodada}
          candidatas={candidatas}
          proximoHref={destinoAposDecidir}
        />
      </div>
    </main>
  );
}

const BOTAO_NAV =
  "flex size-[42px] items-center justify-center rounded-11 bg-white text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)]";
