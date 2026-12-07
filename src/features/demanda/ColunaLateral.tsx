import type { ReactNode } from "react";

import { formatarDataHora } from "@/lib/format/datas";
import type { DemandaDetalhe, StatusDemanda } from "@/server/painel/dominio";
import { cn } from "@/ui/cn";
import { Icon } from "@/ui/Icon";
import { Panel } from "@/ui/Panel";
import { glifoSituacao, rotuloSituacao, StatusPill } from "@/ui/StatusPill";

import type { FonteDeTiles } from "@/features/mapa/tipos";

import { CoordenadasDaDemanda } from "./CoordenadasDaDemanda";
import { EnderecoDaDemanda, LinhasDeEndereco } from "./EnderecoDaDemanda";

/** Why the address and the coordinates are "aproximados" (tooltip of the address label). */
export const TITULO_APROXIMADO =
  "A localização da demanda é arredondada em cerca de 55 m, então o endereço é aproximado e não tem número.";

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
    <Panel title="Ciclo de vida" headingLevel={2}>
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
                <Icon
                  name={glifoSituacao(etapa) ?? "s-open"}
                  size={20}
                  strokeWidth={etapa === "RESOLVIDA" ? 2.4 : undefined}
                  className={cn(
                    "shrink-0",
                    atual ? COR_DA_ETAPA[etapa] : passada ? "text-ink-3" : "text-ctl",
                  )}
                />
                {ultima ? null : <span className="my-1 min-h-4 w-0.5 flex-1 bg-line-2" />}
              </span>
              <span className={cn("flex flex-col gap-0.5", ultima ? "" : "pb-3.5")}>
                <span className={atual ? "font-bold text-ink" : "font-bold text-ink-2"}>
                  {rotulo}
                  {atual ? <span className="sr-only"> (atual)</span> : null}
                </span>
                {dica === undefined ? null : (
                  <span className="text-[14px] leading-[1.45] text-ink-3">{dica}</span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

const COR_DA_ETAPA: Readonly<Record<StatusDemanda, string>> = {
  ABERTA: "text-situacao-aberta-fg",
  EM_ANDAMENTO: "text-situacao-em-andamento-fg",
  RESOLVIDA: "text-situacao-resolvida-fg",
  REJEITADA: "text-situacao-rejeitada-fg",
};

/**
 * Status history as the repository gave it (spec AC-19): status, date and time, "pelo sistema"
 * or "por {nome}", and the reason of a reopening (free text typed by a manager: text only).
 */
export function HistoricoSituacao({ historico }: { historico: DemandaDetalhe["historico"] }) {
  return (
    <Panel title="Histórico de situação" headingLevel={2}>
      {historico.length === 0 ? (
        <p className="text-[14.5px] text-ink-2">Sem alterações de situação.</p>
      ) : (
        <ol className="flex flex-col gap-3.5">
          {historico.map((evento, indice) => {
            const quando = formatarDataHora(evento.em);
            return (
              <li key={`${evento.em}-${indice}`} className="flex flex-col gap-[3px] text-[15px]">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">
                    {indice === 0 && evento.statusAnterior === undefined ? "Criada como" : "Mudou para"}
                  </span>
                  <StatusPill status={evento.status} />
                </span>
                <span className="text-[14px] leading-[1.45] text-ink-3">
                  {quando ?? "Data indisponível"} ·{" "}
                  {evento.gestorNome ? `por ${evento.gestorNome}` : "pelo sistema"}
                </span>
                {evento.motivo ? (
                  <span className="text-[14px] break-words text-ink-2">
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
export function RaioAgrupamento({
  metros,
  mapa,
  coordenadas,
  endereco,
  bairro,
  tiles,
}: {
  metros: number;
  mapa?: ReactNode;
  /** The demanda's point, shown and copyable under the radius (absent without a point). */
  coordenadas?: { latitude: number; longitude: number };
  /** Approximate street from the backend (V16); without it the browser looks the point up (`tiles`). */
  endereco?: string;
  bairro?: string;
  /** Map source for the browser lookup; absent: no lookup. */
  tiles?: FonteDeTiles;
}) {
  // The address moved here from the demanda header (owner, 2026-12-04), right above the coordinates.
  const valorEndereco = endereco ? (
    <LinhasDeEndereco via={endereco} regiao={bairro} />
  ) : coordenadas !== undefined && tiles !== undefined ? (
    <EnderecoDaDemanda latitude={coordenadas.latitude} longitude={coordenadas.longitude} tiles={tiles} />
  ) : (
    "Endereço indisponível"
  );
  return (
    <section
      aria-labelledby="titulo-raio"
      className="overflow-hidden rounded-14 bg-white shadow-[inset_0_0_0_1px_var(--color-line)]"
    >
      {mapa}
      <div className="flex items-center justify-between px-4 py-3 text-[14.5px]">
        <h2 id="titulo-raio" className="font-normal text-ink-2">
          Raio de agrupamento
        </h2>
        <p className="font-extrabold tabular-nums text-ink">{Math.round(metros)} m</p>
      </div>
      <div className="flex flex-col border-t border-line px-4 py-2.5 text-[14.5px]">
        <span className="text-[13px] text-ink-3" title={TITULO_APROXIMADO}>
          Endereço aproximado
        </span>
        <span className="font-semibold break-words text-ink">{valorEndereco}</span>
      </div>
      {coordenadas === undefined ? null : (
        <CoordenadasDaDemanda latitude={coordenadas.latitude} longitude={coordenadas.longitude} />
      )}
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
                <span className="text-[14px] break-words text-ink-2">
                  Protocolo {uniao.numeroProtocolo}
                </span>
              ) : null}
              <span className="text-[14px] text-ink-3">
                {quando ?? "Data indisponível"} · por {uniao.gestorNome}
              </span>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}
