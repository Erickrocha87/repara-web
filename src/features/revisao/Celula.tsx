import type { ReactNode } from "react";

import { cn } from "@/ui/cn";

/**
 * Side-by-side comparison of the review (`Revisao.dc.html`, `.cmp`): a panel of three columns
 * (row label, new occurrence, candidate) and six rows. The two columns are sub-grids of the
 * review's page grid, so their rows line up. The visible row labels are decorative
 * (`RotulosDaComparacao`, hidden from assistive tech); every cell carries its own label for screen
 * readers instead.
 */

export const LINHAS_DA_COMPARACAO = ["", "Problema", "Local", "Fotos", "Descrição", "Contexto"] as const;

/** Placement of the comparison in the page grid: rows 3 to 8, from `lg`. */
export const POSICAO_DA_COMPARACAO = "lg:row-span-6 lg:row-start-3";

/** Tint of the "Problema" row (the design's quiet band). */
export const FUNDO_PROBLEMA = "bg-head";

/** A column of the comparison: six rows in the page grid on `lg`, a plain card below. */
export const COLUNA_DA_COMPARACAO = cn(
  "grid min-w-0 lg:grid-rows-subgrid",
  POSICAO_DA_COMPARACAO,
  "max-lg:rounded-14 max-lg:bg-white max-lg:shadow-[inset_0_0_0_1px_var(--color-line)]",
);

export function Celula({
  rotulo,
  primeira = false,
  className,
  children,
}: {
  /** Row name, read by screen readers; empty for the header row. */
  rotulo: string;
  primeira?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "min-w-0 px-[22px] py-4 lg:border-l lg:border-line",
        primeira ? "" : "border-t border-line",
        className,
      )}
    >
      {rotulo === "" ? null : <span className="sr-only">{rotulo}</span>}
      {children}
    </div>
  );
}

/** Background panel and visible row labels, behind the two columns. Only from `lg`. */
export function RotulosDaComparacao() {
  return (
    <>
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none hidden rounded-14 bg-white shadow-[inset_0_0_0_1px_var(--color-line)] lg:col-span-3 lg:col-start-1 lg:block",
          POSICAO_DA_COMPARACAO,
        )}
      />
      <div
        aria-hidden="true"
        className={cn("hidden lg:col-start-1 lg:grid lg:grid-rows-subgrid", POSICAO_DA_COMPARACAO)}
      >
        {LINHAS_DA_COMPARACAO.map((nome, indice) => (
          <span
            key={nome}
            className={cn(
              "px-[22px] py-4 text-[13.5px] font-bold text-ink-3",
              indice === 0 ? "" : "border-t border-line",
              nome === "Problema" ? FUNDO_PROBLEMA : "",
            )}
          >
            {nome}
          </span>
        ))}
      </div>
    </>
  );
}
