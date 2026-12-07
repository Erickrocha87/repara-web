"use client";

import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { cn } from "@/ui/cn";

/**
 * Notice of the per-occurrence actions (spec AC-23, AC-24). After a success the card that
 * hosted the action usually leaves the list (it stays when a category correction answers
 * `reavaliacao: false`), so the notice cannot live in the card: it lives here, around the list,
 * which stays mounted. It is rendered only after a success and takes focus (the button that had
 * focus is gone, with its card or its panel): a focused group is the one announcement, so it is
 * not also a live region. A split adds the link "Ver nova demanda {id}".
 *
 * An unknown outcome of an action (WD7) is shown here too, as an `alerta` (error tint, same
 * announcement): the change may have been applied, so the refreshed list may no longer have the
 * card that sent it.
 */

/** Error summary look of the design (`.err`): shared by the occurrence dialogs and the category panel. */
export const CLASSES_RESUMO_DE_ERRO =
  "rounded-14 bg-erro-bg px-4 py-3.5 text-[15px] leading-[1.45] font-semibold text-erro-ink";

export type AvisoOcorrencia = {
  mensagem: string;
  /** Only for a split. */
  demandaNovaId?: number;
  /** Not a success: shown in the error tint. */
  alerta?: true;
};

const ContextoAviso = createContext<((aviso: AvisoOcorrencia) => void) | undefined>(undefined);

/** Announces a notice; a no-op outside `AvisosOcorrencias`. */
export function useAnunciarOcorrencia(): (aviso: AvisoOcorrencia) => void {
  const anunciar = useContext(ContextoAviso);
  return anunciar ?? (() => undefined);
}

export function AvisosOcorrencias({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<AvisoOcorrencia | undefined>(undefined);
  const regiao = useRef<HTMLDivElement>(null);
  const idMensagem = useId();

  // Runs after the dialog's own cleanup (which tries to refocus the removed trigger).
  useEffect(() => {
    if (aviso !== undefined) regiao.current?.focus();
  }, [aviso]);

  return (
    <ContextoAviso.Provider value={setAviso}>
      {aviso === undefined ? null : (
        <div
          ref={regiao}
          role="group"
          // Named by its message, so focusing the group announces the text and not a bare label.
          aria-labelledby={idMensagem}
          tabIndex={-1}
          className={cn(
            "flex flex-wrap items-center gap-x-4 gap-y-1 rounded-14 px-4 py-3.5 text-[15.5px] leading-[1.45] font-bold",
            aviso.alerta ? "bg-erro-bg text-erro-ink" : "bg-brand-tint text-brand-ink",
          )}
        >
          <p id={idMensagem}>{aviso.mensagem}</p>
          {aviso.demandaNovaId === undefined ? null : (
            <Link
              href={`/demandas/${aviso.demandaNovaId}`}
              prefetch={false}
              className="underline"
            >
              Ver nova demanda {aviso.demandaNovaId}
            </Link>
          )}
        </div>
      )}
      {children}
    </ContextoAviso.Provider>
  );
}
