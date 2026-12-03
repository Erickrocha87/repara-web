import Link from "next/link";
import type { ReactNode } from "react";

import { formatarDiaMes } from "@/lib/format/datas";
import { diasEmAberto, LIMITE_ALERTA_DIAS, rotuloDias } from "@/lib/format/dias";
import { STATUS_ENCERRADOS, type DemandaDetalhe } from "@/server/painel/dominio";
import { CategoriaIcon } from "@/ui/CategoriaBadge";
import { cn } from "@/ui/cn";
import { Icon } from "@/ui/Icon";
import { StatusPill } from "@/ui/StatusPill";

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

/**
 * Header of the demanda (spec AC-17): breadcrumb, category, status pill, address and the
 * three indicators. `agora` is injected (the Server Component reads the clock after the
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
    <header className="flex flex-col">
      <nav aria-label="Trilha">
        <ol className="flex items-center gap-2 text-[14px] text-ink-3">
          <li>
            <Link
              href="/demandas"
              className="flex items-center gap-1 font-semibold text-ink-2 hover:text-ink"
            >
              <Icon name="back" size={16} />
              Fila de demandas
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="tabular-nums">
            Demanda {demanda.id}
          </li>
        </ol>
      </nav>

      <div className="flex flex-wrap items-start gap-4 pt-3.5">
        <CategoriaIcon codigo={demanda.categoria.codigo} size={52} className="rounded-14" />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">
              {demanda.categoria.nome}
            </h1>
            <StatusPill status={demanda.status} />
          </div>
          <p className="text-[15px] text-ink-2">
            {demanda.endereco ? (
              <>
                {demanda.endereco}
                {demanda.bairro ? ` – ${demanda.bairro}` : ""}
              </>
            ) : (
              "Endereço indisponível"
            )}
          </p>
        </div>
        {acoes ? <div className="flex flex-wrap items-start gap-2.5">{acoes}</div> : null}
      </div>

      <ul aria-label="Indicadores" className="flex flex-wrap gap-3 pt-5">
        <li className={INDICADOR}>
          <span className="text-[24px] font-extrabold tabular-nums">{demanda.relatos}</span>
          <span className="text-[13.5px] leading-[1.45] text-ink-3">
            {demanda.relatos === 1 ? "relato independente" : "relatos independentes"}
          </span>
        </li>
        <li className={INDICADOR}>
          {encerrada || dias === undefined ? (
            <span className="text-[17px] leading-[29px] font-bold text-ink-2">
              {textoPeriodo(demanda, agora)}
            </span>
          ) : (
            <>
              <span
                className={cn(
                  "text-[24px] font-extrabold tabular-nums",
                  dias >= LIMITE_ALERTA_DIAS ? "text-warn" : "text-ink",
                )}
              >
                {dias === 0 ? "Hoje" : rotuloDias(dias)}
              </span>
              <span className="text-[13.5px] leading-[1.45] text-ink-3">
                {desde === undefined ? "em aberto" : `em aberto, desde ${desde}`}
              </span>
              <span className="sr-only">{textoPeriodo(demanda, agora)}</span>
            </>
          )}
        </li>
        <li className={INDICADOR}>
          {demanda.numeroProtocolo ? (
            <span className="text-[17px] leading-[29px] font-bold tabular-nums text-ink">
              {demanda.numeroProtocolo}
            </span>
          ) : (
            <span className="text-[17px] leading-[29px] font-bold text-ink-3">Não informado</span>
          )}
          <span className="text-[13.5px] leading-[1.45] text-ink-3">protocolo oficial</span>
        </li>
      </ul>

      {encerrada ? (
        <p id={ID_AVISO_ENCERRADA} className="pt-4 text-[14.5px] font-bold text-ink-2">
          Demanda encerrada.
        </p>
      ) : null}
    </header>
  );
}

const INDICADOR =
  "flex min-w-[160px] flex-col gap-0.5 rounded-14 bg-white px-[18px] py-3.5 shadow-[inset_0_0_0_1px_var(--color-line)]";
