import type { ReactNode } from "react";

import { formatarDataHora, formatarDiaMes } from "@/lib/format/datas";
import { diasEmAberto, LIMITE_ALERTA_DIAS, rotuloDias } from "@/lib/format/dias";
import { STATUS_ENCERRADOS, type DemandaDetalhe } from "@/server/painel/dominio";
import { Aviso } from "@/ui/Aviso";
import { CategoriaIcon } from "@/ui/CategoriaBadge";
import { cn } from "@/ui/cn";
import { Icon } from "@/ui/Icon";
import { rotuloSituacao, StatusPill } from "@/ui/StatusPill";


/** Id of the "Demanda encerrada." notice, referenced by the disabled action buttons (AC-20). */
export const ID_AVISO_ENCERRADA = "aviso-demanda-encerrada";

/** Closed by status or by `encerradoEm`: either one is enough (the repository may send only one). */
export function estaEncerrada(demanda: DemandaDetalhe): boolean {
  return STATUS_ENCERRADOS.includes(demanda.status) || demanda.encerradoEm !== undefined;
}

/** "N dias em aberto, desde D mmm" or "Encerrada em D mmm" (spec AC-17). */
export function textoPeriodo(demanda: DemandaDetalhe, agora: Date): string {
  const desde = formatarDiaMes(demanda.criadoEm);
  if (estaEncerrada(demanda)) {
    const em = demanda.encerradoEm === undefined ? undefined : formatarDiaMes(demanda.encerradoEm);
    return em === undefined ? "Encerrada" : `Encerrada em ${em}`;
  }
  const dias = diasEmAberto(demanda.criadoEm, agora);
  if (dias === undefined || desde === undefined) return "Data de abertura indisponível";
  if (dias === 0) return `Aberta hoje, desde ${desde}`;
  return `${dias === 1 ? "1 dia" : `${dias} dias`} em aberto, desde ${desde}`;
}

const ENCERRADA_RESTO =
  "Unir, separar e corrigir categoria ficam indisponíveis; para mudar algo, reabra a demanda.";

/**
 * Detail of the closed notice (C9, from `historico`): which closing status, when, by whom and with
 * which protocol, each part only when it is known. The demanda's own closing event is the last
 * `historico` entry with a closed status; without one the date falls back to `encerradoEm`.
 */
export function textoEncerramento(demanda: DemandaDetalhe): string {
  const evento = [...demanda.historico].reverse().find((e) => STATUS_ENCERRADOS.includes(e.status));
  const status = evento?.status ?? demanda.status;
  const rotulo = STATUS_ENCERRADOS.includes(status) ? rotuloSituacao(status) : "Encerrada";
  const quando = formatarDataHora(evento?.em ?? demanda.encerradoEm ?? "");
  const nome = evento?.gestorNome;
  const protocolo = demanda.numeroProtocolo;
  return [
    `${rotulo}${quando === undefined ? "" : ` em ${quando}`}`,
    nome ? `, por ${nome}` : "",
    protocolo ? `, com o protocolo ${protocolo}` : "",
    `. ${ENCERRADA_RESTO}`,
  ].join("");
}

/**
 * Header of the demanda (spec AC-17): "Demanda N" with the status pill, then one line of facts:
 * category, independent reports, days open and the official protocol (owner, 2026-12-04). The
 * approximate address lives in the side card, above the coordinates. `agora` is injected (the Server Component reads the clock after the
 * session check). Shows no citizen data.
 */
export function CabecalhoDemanda({
  demanda,
  agora,
  acoes,
}: {
  demanda: DemandaDetalhe;
  agora: Date;
  /**
   * Action buttons of the demanda (spec AC-20). T11 puts "Alterar situação" here; T12 adds
   * "Unir". Each one follows the closed rule and points `aria-describedby` at `ID_AVISO_ENCERRADA`.
   */
  acoes?: ReactNode;
}) {
  const encerrada = estaEncerrada(demanda);
  const dias = encerrada ? undefined : diasEmAberto(demanda.criadoEm, agora);
  const desde = formatarDiaMes(demanda.criadoEm);
  return (
    <header className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-x-[18px] gap-y-3.5">
        <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.03em] text-ink tabular-nums">
              {/* "#" marks the number as an id (owner, 2026-12-04); hidden from screen readers, which
                  would read it aloud ("cerquilha"): they hear "Demanda 3226". */}
              Demanda <span aria-hidden="true" className="text-ink-3">#</span>
              {demanda.id}
            </h1>
            <StatusPill status={demanda.status} />
          </div>
          <ul
            aria-label="Indicadores"
            className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[14.5px] text-ink-2"
          >
            <li className={INDICADOR}>
              <CategoriaIcon codigo={demanda.categoria.codigo} size={26} className="-my-1 rounded-[7px]" />
              <span>Categoria:</span>
              <b className="font-bold text-ink">{demanda.categoria.nome}</b>
            </li>
            <li className={INDICADOR}>
              <Icon name="users" size={16} className="text-ink-3" />
              <b className="font-bold tabular-nums text-ink">{demanda.relatos}</b>
              <span>{demanda.relatos === 1 ? "relato independente" : "relatos independentes"}</span>
            </li>
            <li className={INDICADOR}>
              {encerrada || dias === undefined ? (
                <>
                  <Icon name="clock" size={16} className="text-ink-3" />
                  <span>{textoPeriodo(demanda, agora)}</span>
                </>
              ) : (
                <>
                  <span
                    aria-hidden="true"
                    className={cn(
                      "inline-flex items-center gap-1.5",
                      dias >= LIMITE_ALERTA_DIAS ? "font-bold text-warn" : undefined,
                    )}
                  >
                    <Icon name="clock" size={16} className={dias >= LIMITE_ALERTA_DIAS ? undefined : "text-ink-3"} />
                    <b className="font-bold tabular-nums">{dias === 0 ? "Aberta hoje" : rotuloDias(dias)}</b>
                    {dias === 0 ? null : <span className="font-normal text-ink-2">em aberto</span>}
                  </span>
                  {desde === undefined ? null : (
                    <span aria-hidden="true" className="-ml-1.5 text-ink-3">
                      , desde {desde}
                    </span>
                  )}
                  <span className="sr-only">{textoPeriodo(demanda, agora)}</span>
                </>
              )}
            </li>
            <li className={INDICADOR}>
              <Icon name="tag" size={16} className="text-ink-3" />
              {demanda.numeroProtocolo ? (
                <>
                  <span>Protocolo</span>
                  <b className="font-bold tabular-nums text-ink">{demanda.numeroProtocolo}</b>
                </>
              ) : (
                <span className="text-ink-3">Sem protocolo oficial</span>
              )}
            </li>
          </ul>
        </div>
        {acoes ? <div className="flex flex-wrap items-center gap-2.5">{acoes}</div> : null}
      </div>


      {encerrada ? (
        <Aviso>
          <p>
            <b id={ID_AVISO_ENCERRADA}>Demanda encerrada.</b> {textoEncerramento(demanda)}
          </p>
        </Aviso>
      ) : demanda.status === "ABERTA" && demanda.numeroProtocolo === undefined ? (
        // C10: tells why "Em andamento" will ask for the protocol; presentation only.
        <Aviso variante="info">
          <p>
            Para colocar esta demanda em andamento, registre o protocolo oficial do órgão responsável.
          </p>
        </Aviso>
      ) : null}
    </header>
  );
}

// Facts of the demanda in one line under the address (owner, 2026-12-04: the three boxes did not
// match the rest of the page); a thin rule separates them.
const INDICADOR =
  "inline-flex items-center gap-1.5 [&:not(:first-child)]:border-l [&:not(:first-child)]:border-line-2 [&:not(:first-child)]:pl-4";
