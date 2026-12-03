import type { ReactNode } from "react";

import { formatarDataHora } from "@/lib/format/datas";
import type { DemandaDetalhe, StatusDemanda } from "@/server/painel/dominio";
import { cn } from "@/ui/cn";
import { Panel } from "@/ui/Panel";
import { rotuloSituacao, StatusPill } from "@/ui/StatusPill";

/** Stages shown in "Ciclo de vida": the last one is the terminal state the demanda is in, or `Resolvida` while it is open. */
export function etapasDoCiclo(status: StatusDemanda): readonly StatusDemanda[] {
  return ["ABERTA", "EM_ANDAMENTO", status === "REJEITADA" ? "REJEITADA" : "RESOLVIDA"];
}

const DICA_DA_ETAPA: Readonly<Partial<Record<StatusDemanda, string>>> = {
  EM_ANDAMENTO: "Exige o protocolo oficial",
  RESOLVIDA: "Encerra a demanda",
  REJEITADA: "Encerra a demanda",
};

/**
 * Static life cycle by the current status (spec AC-19), drawn as the design's vertical timeline.
 * The current stage has text ("atual") and `aria-current`, not only color. While the demanda is
 * open the last stage reads "Resolvida ou rejeitada".
 */
export function CicloDeVida({ status, desde }: { status: StatusDemanda; desde?: string }) {
  const etapas = etapasDoCiclo(status);
  const indiceAtual = etapas.indexOf(status);
  const aberta = status === "ABERTA" || status === "EM_ANDAMENTO";
  return (
    <Panel title="Ciclo de vida" headingLevel={2} className="p-[18px]">
      <ol className="flex flex-col">
        {etapas.map((etapa, indice) => {
          const atual = etapa === status;
          const passada = indice < indiceAtual;
          const ultima = indice === etapas.length - 1;
          const rotulo =
            ultima && aberta ? "Resolvida ou rejeitada" : rotuloSituacao(etapa);
          const dica = atual
            ? desde === undefined
              ? "Atual"
              : `Atual, desde ${desde}`
            : DICA_DA_ETAPA[etapa];
          return (
            <li key={etapa} aria-current={atual ? "step" : undefined} className="flex gap-3">
              <span aria-hidden="true" className="flex flex-col items-center">
                <span
                  className={cn(
                    "size-[22px] shrink-0 rounded-full",
                    atual
                      ? CORES_DA_ETAPA[etapa]
                      : passada
                        ? "bg-line-2"
                        : "shadow-[inset_0_0_0_2px_var(--color-line-2)]",
                  )}
                />
                {ultima ? null : <span className="my-1 min-h-4 w-0.5 flex-1 bg-line-2" />}
              </span>
              <span className={cn("flex flex-col gap-0.5", ultima ? "" : "pb-3.5")}>
                <span className={atual ? "font-bold text-ink" : "font-semibold text-ink-2"}>
                  {rotulo}
                  {atual ? <span className="sr-only"> (atual)</span> : null}
                </span>
                {dica === undefined ? null : (
                  <span className="text-[13.5px] leading-[1.45] text-ink-3">{dica}</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

const CORES_DA_ETAPA: Readonly<Record<StatusDemanda, string>> = {
  ABERTA: "bg-situacao-aberta-fg shadow-[0_0_0_4px_var(--color-situacao-aberta-bg)]",
  EM_ANDAMENTO: "bg-situacao-em-andamento-fg shadow-[0_0_0_4px_var(--color-situacao-em-andamento-bg)]",
  RESOLVIDA: "bg-situacao-resolvida-fg shadow-[0_0_0_4px_var(--color-situacao-resolvida-bg)]",
  REJEITADA: "bg-situacao-rejeitada-fg shadow-[0_0_0_4px_var(--color-situacao-rejeitada-bg)]",
};

/**
 * Status history as the repository gave it (spec AC-19): status, date and time, "pelo sistema"
 * or "por {nome}", and the reason of a reopening (free text typed by a manager: text only).
 */
export function HistoricoSituacao({ historico }: { historico: DemandaDetalhe["historico"] }) {
  return (
    <Panel title="Histórico de situação" headingLevel={2} className="p-[18px]">
      {historico.length === 0 ? (
        <p className="text-[14px] text-ink-2">Sem alterações de situação.</p>
      ) : (
        <ol className="flex flex-col gap-3.5">
          {historico.map((evento, indice) => {
            const quando = formatarDataHora(evento.em);
            return (
              <li key={`${evento.em}-${indice}`} className="flex flex-col gap-[3px] text-[14px]">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">
                    {indice === 0 && evento.statusAnterior === undefined ? "Criada como" : "Mudou para"}
                  </span>
                  <StatusPill status={evento.status} />
                </span>
                <span className="text-[13.5px] leading-[1.45] text-ink-3">
                  {quando ?? "Data indisponível"} ·{" "}
                  {evento.gestorNome ? `por ${evento.gestorNome}` : "pelo sistema"}
                </span>
                {evento.motivo ? (
                  <span className="text-[13.5px] break-words text-ink-2">
                    Motivo da reabertura: {evento.motivo}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </Panel>
  );
}

/**
 * Grouping radius (spec AC-19), at the foot of the mini-map when the demanda has a position
 * (design), or alone.
 */
export function RaioAgrupamento({ metros, mapa }: { metros: number; mapa?: ReactNode }) {
  return (
    <section
      aria-labelledby="titulo-raio"
      className="overflow-hidden rounded-14 bg-white shadow-[inset_0_0_0_1px_var(--color-line)]"
    >
      {mapa}
      <div className="flex items-center justify-between px-4 py-3 text-[13.5px]">
        <h2 id="titulo-raio" className="font-normal text-ink-2">
          Raio de agrupamento
        </h2>
        <p className="font-bold tabular-nums text-ink">{Math.round(metros)} m</p>
      </div>
    </section>
  );
}

/**
 * Direct absorptions of this demanda by a union (WD6 AC-9). Shown only when there are some, to
 * every panel role. Plain text and no link: the absorbed id answers `404` on the detail route.
 * Staff names and protocols are text only.
 */
export function UnioesDemanda({ unioes }: { unioes: DemandaDetalhe["unioes"] }) {
  if (unioes.length === 0) return null;
  return (
    <Panel title="Demandas unidas a esta" headingLevel={2}>
      <ol className="flex flex-col gap-3">
        {unioes.map((uniao, indice) => {
          const quando = formatarDataHora(uniao.em);
          return (
            <li key={`${uniao.demandaId}-${indice}`} className="flex flex-col gap-1">
              <span className="text-[14.5px] font-bold text-ink">Demanda {uniao.demandaId}</span>
              {uniao.numeroProtocolo ? (
                <span className="text-[13.5px] break-words text-ink-2">
                  Protocolo {uniao.numeroProtocolo}
                </span>
              ) : null}
              <span className="text-[13.5px] text-ink-3">
                {quando ?? "Data indisponível"} · por {uniao.gestorNome}
              </span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
