import type { ReactNode } from "react";

import { formatarDataHora } from "@/lib/format/datas";
import type { Ocorrencia } from "@/server/painel/dominio";
import { Icon } from "@/ui/Icon";

import { FotoGrade } from "./FotoGrade";

/** "Agrupada automaticamente", "Confirmada na revisão por {nome}" or nothing (spec AC-18). */
export function rotuloOrigem(ocorrencia: Ocorrencia): string | undefined {
  switch (ocorrencia.origem) {
    case "AUTOMATICA":
      return "Agrupada automaticamente";
    case "REVISAO":
      return ocorrencia.revisadaPor
        ? `Confirmada na revisão por ${ocorrencia.revisadaPor}`
        : "Confirmada na revisão";
    default:
      return undefined;
  }
}

/**
 * One occurrence of the demanda (spec AC-18). The author is only "Relato anônimo" or
 * "Relato com conta": the identity of a citizen is never shown (A3, Q6), and nothing in
 * `Ocorrencia` carries it. The description is free text from a citizen and is rendered
 * as text only (React escapes it; no HTML).
 */
export function OcorrenciaCard({
  ocorrencia,
  acoes,
}: {
  ocorrencia: Ocorrencia;
  /** Per-occurrence actions (T13: "Separar em nova demanda", "Corrigir categoria"). */
  acoes?: ReactNode;
}) {
  const data = formatarDataHora(ocorrencia.criadoEm);
  const origem = rotuloOrigem(ocorrencia);
  return (
    <article
      // Grid: the actions (inside `acoes`, a `display: contents` wrapper) sit at the top right next to
      // the header from `sm` up; everything else spans the card. The ring turns brand while the
      // inline "Corrigir categoria" panel of this card is open.
      className="grid grid-cols-1 gap-x-4 gap-y-3 rounded-14 bg-white p-5 shadow-[inset_0_0_0_1px_var(--color-line)] has-[[data-corrigindo]]:shadow-[inset_0_0_0_2px_var(--color-brand)] sm:grid-cols-[minmax(0,1fr)_auto]"
    >
      <header className="flex min-h-[38px] flex-wrap items-center gap-x-2.5 gap-y-1 sm:col-start-1 sm:row-start-1">
        <h3 className="inline-flex items-center gap-2 text-[15.5px] font-bold text-ink">
          <Icon name={ocorrencia.identificada ? "user" : "anon"} size={16} />
          {ocorrencia.identificada ? "Relato com conta" : "Relato anônimo"}
        </h3>
        <span aria-hidden="true" className="text-ink-3">
          ·
        </span>
        {data === undefined ? (
          <span className="text-[14px] text-ink-3">Data indisponível</span>
        ) : (
          <time dateTime={ocorrencia.criadoEm} className="text-[14px] tabular-nums text-ink-3">
            {data}
          </time>
        )}
      </header>

      <p className="max-w-[72ch] whitespace-pre-line break-words text-[16px] leading-[1.55] text-ink sm:col-span-2">
        {ocorrencia.descricao}
      </p>

      {ocorrencia.imagens.length > 0 ? (
        <div className="sm:col-span-2">
          <FotoGrade fotos={ocorrencia.imagens} data={data ?? "data indisponível"} variante="compacta" />
        </div>
      ) : null}

      <ul
        aria-label="Detalhes do relato"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13.5px] text-ink-3 sm:col-span-2 [&>li:not(:first-child)]:before:mr-3 [&>li:not(:first-child)]:before:content-['·']"
      >
        {ocorrencia.precisaoGps === undefined ? null : (
          <li className="inline-flex items-center gap-1.5">
            <Icon name="locate" size={14} />
            GPS ±{Math.round(ocorrencia.precisaoGps)} m
          </li>
        )}
        <li>A {Math.round(ocorrencia.distanciaMetros)} m do centro da demanda</li>
        {origem === undefined ? null : (
          <li className="inline-flex items-center gap-1.5">
            <Icon name={ocorrencia.origem === "REVISAO" ? "check" : "auto"} size={14} />
            {origem}
          </li>
        )}
      </ul>

      {acoes}
    </article>
  );
}
