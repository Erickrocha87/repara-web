"use client";

import Link from "next/link";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Notice of the review decisions (spec AC-27). After a decision the screen moves to the next
 * item, so the notice cannot live in the item: it lives here, in the layout of `/revisao`, which
 * stays mounted across the navigation. It is shown only after a decision (or when another
 * manager already decided) and takes focus: a focused group is the one announcement, so it is
 * not also a live region. A decision that ended in a demanda adds the link "Ver demanda {id}".
 */

export type AvisoRevisao = {
  mensagem: string;
  /** The demanda the occurrence ended up in; absent when someone else had decided. */
  demandaId?: number;
};

const ContextoAviso = createContext<((aviso: AvisoRevisao) => void) | undefined>(undefined);

/** Announces a notice; a no-op outside `AvisosRevisao`. */
export function useAnunciarRevisao(): (aviso: AvisoRevisao) => void {
  const anunciar = useContext(ContextoAviso);
  return anunciar ?? (() => undefined);
}

export function AvisosRevisao({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState<AvisoRevisao | undefined>(undefined);
  const regiao = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (aviso !== undefined) regiao.current?.focus();
  }, [aviso]);

  return (
    <ContextoAviso.Provider value={setAviso}>
      {aviso === undefined ? null : (
        <div className="px-8 pt-8">
          <div
            // A new notice is a new element, so the focus effect runs again.
            key={`${aviso.mensagem}-${aviso.demandaId ?? ""}`}
            ref={regiao}
            role="group"
            aria-label="Aviso"
            tabIndex={-1}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-12 border border-line bg-canvas p-4 text-[14.5px] font-bold text-brand"
          >
            <p>{aviso.mensagem}</p>
            {aviso.demandaId === undefined ? null : (
              <Link href={`/demandas/${aviso.demandaId}`} prefetch={false} className="underline">
                Ver demanda {aviso.demandaId}
              </Link>
            )}
          </div>
        </div>
      )}
      {children}
    </ContextoAviso.Provider>
  );
}
