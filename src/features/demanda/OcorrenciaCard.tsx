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
    <article className="flex flex-col gap-3 rounded-14 border border-line bg-white p-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-2 text-[15px] font-bold text-ink">
          <Icon name={ocorrencia.identificada ? "user" : "anon"} size={18} />
          {ocorrencia.identificada ? "Relato com conta" : "Relato anônimo"}
        </h3>
        {data === undefined ? (
          <span className="text-[13.5px] text-ink-3">Data indisponível</span>
        ) : (
          <time dateTime={ocorrencia.criadoEm} className="text-[13.5px] text-ink-3">
            {data}
          </time>
        )}
      </header>

      {ocorrencia.imagens.length > 0 ? (
        <FotoGrade fotos={ocorrencia.imagens} data={data ?? "data indisponível"} />
      ) : null}

      <p className="whitespace-pre-line break-words text-[14.5px] text-ink">{ocorrencia.descricao}</p>

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13.5px] text-ink-3">
        {ocorrencia.precisaoGps === undefined ? null : (
          <span>GPS ±{Math.round(ocorrencia.precisaoGps)} m</span>
        )}
        <span>A {Math.round(ocorrencia.distanciaMetros)} m do centro da demanda</span>
        {origem === undefined ? null : <span className="font-bold text-ink-2">{origem}</span>}
      </p>

      {acoes}
    </article>
  );
}
