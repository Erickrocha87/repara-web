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

/**
 * Notice of the per-occurrence actions (spec AC-23, AC-24). After a success the card that
 * hosted the action leaves the list, so the notice cannot live in the card: it lives here, around
 * the list, which stays mounted. It is rendered only after a success and takes focus (the
 * card, and the button that had focus, are gone): a focused group is the one announcement, so it
 * is not also a live region. A split adds the link "Ver nova demanda {id}".
 */

export type AvisoOcorrencia = {
  mensagem: string;
  /** Only for a split. */
  demandaNovaId?: number;
};

const ContextoAviso = createContext<((aviso: AvisoOcorrencia) => void) | undefined>(undefined);

/** Announces a success; a no-op outside `AvisosOcorrencias`. */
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
          className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-12 border border-line bg-canvas p-4 text-[14.5px] font-bold text-brand"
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
