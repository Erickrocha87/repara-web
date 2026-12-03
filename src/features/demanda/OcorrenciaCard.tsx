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
    <article className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-3.5 rounded-14 bg-white p-5 shadow-[inset_0_0_0_1px_var(--color-line)]">
      <header className="col-start-1 row-start-1 flex min-h-[34px] flex-wrap items-center gap-x-2.5 gap-y-1">
        <h3 className="inline-flex items-center gap-2 text-[14.5px] font-bold text-ink">
          <Icon name={ocorrencia.identificada ? "user" : "anon"} size={16} />
          {ocorrencia.identificada ? "Relato com conta" : "Relato anônimo"}
        </h3>
        {data === undefined ? (
          <span className="text-[13.5px] text-ink-3">Data indisponível</span>
        ) : (
          <time dateTime={ocorrencia.criadoEm} className="text-[13.5px] tabular-nums text-ink-3">
            {data}
          </time>
        )}
      </header>

      {ocorrencia.imagens.length > 0 ? (
        <div className="col-span-2">
          <FotoGrade fotos={ocorrencia.imagens} data={data ?? "data indisponível"} />
        </div>
      ) : null}

      <p className="col-span-2 max-w-[72ch] whitespace-pre-line break-words text-[15px] leading-normal text-ink">
        {ocorrencia.descricao}
      </p>

      <p className="col-span-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13.5px] text-ink-2">
        {ocorrencia.precisaoGps === undefined ? null : (
          <span className="inline-flex items-center gap-1.5">
            <Icon name="locate" size={16} />
            GPS ±{Math.round(ocorrencia.precisaoGps)} m
          </span>
        )}
        <span>A {Math.round(ocorrencia.distanciaMetros)} m do centro da demanda</span>
        {origem === undefined ? null : (
          <span className="inline-flex h-6 items-center gap-1.5 rounded-[7px] bg-canvas px-[9px] text-[12.5px] font-semibold text-ink-2">
            <Icon name={ocorrencia.origem === "REVISAO" ? "check" : "auto"} size={16} />
            {origem}
          </span>
        )}
      </p>

      {acoes}
    </article>
  );
}
