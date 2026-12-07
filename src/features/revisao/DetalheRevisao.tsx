import Link from "next/link";
import { notFound } from "next/navigation";

import { ErroDaDemanda } from "@/features/demanda/ErroDaDemanda";
import { lerIdDemanda } from "@/features/demanda/parametros";
import { sessaoOuTela } from "@/features/shell/sessao-ou-tela";
import { diasEmAberto } from "@/lib/format/dias";
import { mensagemDaFalha, type PainelFailure } from "@/server/api/falhas";
import { MAX_TAMANHO_PAGINA } from "@/server/painel/dominio";
import { cn } from "@/ui/cn";
import { Icon, type IconName } from "@/ui/Icon";
import { EmptyState } from "@/ui/States";

import { RotulosDaComparacao } from "./Celula";
import { ProvedorDeFotos } from "./FotosDaRevisao";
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
    <main className="flex flex-col gap-6 px-10 pt-7 pb-10">
      <ErroDaDemanda
        titulo="Não foi possível carregar a revisão."
        mensagem={mensagemDaFalha(falha)}
        reentrar={falha.tipo === "naoAutenticado"}
      />
    </main>
  );
}

const LINK_COMO_BOTAO =
  "inline-flex min-h-11 items-center justify-center rounded-10 bg-white px-[18px] text-[15px] font-bold text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-hover hover:shadow-[inset_0_0_0_1px_var(--color-ctl)]";

function TelaSemItem({
  titulo,
  descricao,
  href,
  rotulo,
  icone,
}: {
  titulo: string;
  descricao?: string;
  href: string;
  rotulo: string;
  icone?: IconName;
}) {
  return (
    <main className="flex min-h-[calc(100dvh-var(--altura-banner,0px)-4rem)] flex-col gap-6 px-10 pt-7 pb-10">
      <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.03em] text-ink">
        Revisão de agrupamento
      </h1>
      <EmptyState
        icon={icone}
        title={titulo}
        description={descricao}
        className="flex-1 justify-center"
        action={
          <Link href={href} className={LINK_COMO_BOTAO}>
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
        icone="check"
        titulo="Nenhuma ocorrência em revisão."
        descricao="Quando o sistema ficar em dúvida sobre um agrupamento, a ocorrência aparece aqui para você decidir."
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

  const comCandidatas = candidatas.length > 0;
  return (
    <main className="flex min-h-[calc(100dvh-var(--altura-banner,0px)-4rem)] flex-col gap-5 px-10 pt-7">
      <header className="flex flex-wrap items-end gap-4">
        <div className="flex flex-1 basis-[420px] flex-col gap-1">
          <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.03em] text-ink">
            Revisão de agrupamento
          </h1>
          <p className="text-[16px] text-ink-2">
            {item.candidatas.length === 0
              ? "O sistema não encontrou uma demanda parecida para comparar."
              : "O sistema achou uma demanda parecida, mas sem confiança para agrupar sozinho."}
          </p>
        </div>
        <nav aria-label="Fila de revisão" className="flex items-center gap-4">
          {indice < 0 ? (
            <p className="text-[15px] text-ink-2 tabular-nums">{fila.valor.total} em revisão</p>
          ) : (
            <>
              <p className="sr-only">{`Ocorrência ${indice + 1} de ${fila.valor.total}`}</p>
              <span aria-hidden="true" className="text-[15px] text-ink-2">
                Ocorrência <b className="text-ink tabular-nums">{indice + 1}</b> de{" "}
                <span className="tabular-nums">{fila.valor.total}</span>
              </span>
            </>
          )}
          <span className="flex gap-1.5">
            {anterior === undefined ? (
              <span aria-disabled="true" className={BOTAO_NAV_DESATIVADO}>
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
                className={BOTAO_NAV_ATIVO}
              >
                <Icon name="back" size={16} />
                <span className="sr-only">Anterior</span>
              </Link>
            )}
            {proximo === undefined ? (
              <span aria-disabled="true" className={BOTAO_NAV_DESATIVADO}>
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
                className={BOTAO_NAV_ATIVO}
              >
                <Icon name="chev" size={16} />
                <span className="sr-only">Próxima</span>
              </Link>
            )}
          </span>
        </nav>
      </header>

      {/* One page grid: `PainelDeRevisao` is `display: contents`, so its parts and the occurrence
          column are placed here (see `Celula.tsx`). Rows: candidate selector, signals, 6 comparison rows,
          messages, decision bar (the last one takes the free height, so the bar sits at the bottom).
          Without a candidate: content, messages, decision bar. */}
      <ProvedorDeFotos nova={item.ocorrencia.imagens} comCandidata={comCandidatas}>
        <div
          className={cn(
            "grid flex-1 grid-cols-1",
            comCandidatas
              ? "lg:grid-cols-[128px_minmax(0,1fr)_minmax(0,1fr)] lg:grid-rows-[repeat(9,auto)_1fr]"
              : "gap-4 lg:grid-cols-2 lg:grid-rows-[1fr_auto_auto]",
          )}
        >
          {comCandidatas ? <RotulosDaComparacao /> : null}
          <NovaOcorrencia ocorrencia={item.ocorrencia} comparacao={comCandidatas} />
          <PainelDeRevisao
            key={item.ocorrencia.id}
            ocorrenciaId={item.ocorrencia.id}
            rodada={item.rodada}
            candidatas={candidatas}
            proximoHref={destinoAposDecidir}
          />
        </div>
      </ProvedorDeFotos>
    </main>
  );
}

// Design `.iconbtn`: 40 px (AC-14), ring in `line-2` and a hover fill; disabled is flatter.
const BOTAO_NAV = "flex size-10 items-center justify-center rounded-10 bg-white";
const BOTAO_NAV_ATIVO = `${BOTAO_NAV} text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-hover hover:shadow-[inset_0_0_0_1px_var(--color-ctl)]`;
const BOTAO_NAV_DESATIVADO = `${BOTAO_NAV} text-ctl shadow-[inset_0_0_0_1px_var(--color-line)]`;
