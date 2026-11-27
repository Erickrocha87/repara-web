import { formatarDataHora } from "@/lib/format/datas";
import type { DemandaDetalhe, StatusDemanda } from "@/server/painel/dominio";
import { Panel } from "@/ui/Panel";
import { rotuloSituacao, StatusPill } from "@/ui/StatusPill";

/** Stages shown in "Ciclo de vida": the last one is the terminal state the demanda is in, or `Resolvida` while it is open. */
export function etapasDoCiclo(status: StatusDemanda): readonly StatusDemanda[] {
  return ["ABERTA", "EM_ANDAMENTO", status === "REJEITADA" ? "REJEITADA" : "RESOLVIDA"];
}

/** Static life cycle by the current status (spec AC-19). The current stage has text ("atual") and `aria-current`, not only color. */
export function CicloDeVida({ status }: { status: StatusDemanda }) {
  const etapas = etapasDoCiclo(status);
  return (
    <Panel title="Ciclo de vida" headingLevel={2}>
      <ol className="flex flex-col gap-2 text-[14.5px]">
        {etapas.map((etapa) => {
          const atual = etapa === status;
          return (
            <li
              key={etapa}
              aria-current={atual ? "step" : undefined}
              className={atual ? "font-bold text-ink" : "text-ink-3"}
            >
              {rotuloSituacao(etapa)}
              {atual ? " (atual)" : ""}
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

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
        <ol className="flex flex-col gap-3">
          {historico.map((evento, indice) => {
            const quando = formatarDataHora(evento.em);
            return (
              <li key={`${evento.em}-${indice}`} className="flex flex-col gap-1">
                <StatusPill status={evento.status} className="self-start" />
                <span className="text-[13.5px] text-ink-3">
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

/** Grouping radius (spec AC-19). */
export function RaioAgrupamento({ metros }: { metros: number }) {
  return (
    <Panel title="Raio de agrupamento" headingLevel={2}>
      <p className="text-[14.5px] text-ink">{Math.round(metros)} m</p>
    </Panel>
  );
}
