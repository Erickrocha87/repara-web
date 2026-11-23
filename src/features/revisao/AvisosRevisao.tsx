"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";

/**
 * Notice of the review decisions (spec AC-27). After a decision the screen moves to the next
 * item, so the notice cannot live in the item: it lives here, in the layout of `/revisao`, which
 * stays mounted across the navigation. It is shown only after a decision (or when another
 * manager already decided) and takes focus: a focused group is the one announcement, so it is
 * not also a live region. The group is named by its message (`aria-labelledby`), so the
 * announcement carries the text and not a bare label. A decision that ended in a demanda adds
 * the link "Ver demanda {id}".
 *
 * The notice belongs to the move it announces: it is shown on the item the screen moves to and is
 * dropped as soon as the user goes to yet another item, so a stale notice never sits on a
 * different item. It remembers the path it was announced from (`origem`) and the first different
 * path it was shown on (`destino`).
 */

export type AvisoRevisao = {
  mensagem: string;
  /** The demanda the occurrence ended up in; absent when someone else had decided. */
  demandaId?: number;
};

type Registro = { aviso: AvisoRevisao; origem: string; destino: string | undefined };

const ContextoAviso = createContext<((aviso: AvisoRevisao) => void) | undefined>(undefined);

/** Announces a notice; a no-op outside `AvisosRevisao`. */
export function useAnunciarRevisao(): (aviso: AvisoRevisao) => void {
  const anunciar = useContext(ContextoAviso);
  return anunciar ?? (() => undefined);
}

export function AvisosRevisao({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const idMensagem = useId();
  const [registro, setRegistro] = useState<Registro | undefined>(undefined);
  const regiao = useRef<HTMLDivElement>(null);

  // Announced before the navigation, so `pathname` is still the item being decided.
  const anunciar = useCallback(
    (aviso: AvisoRevisao) => setRegistro({ aviso, origem: pathname, destino: undefined }),
    [pathname],
  );

  // State adjusted while rendering (no effect, no flash of the stale notice): the first path
  // different from the origin is where the notice belongs; any path after that drops it.
  if (registro !== undefined && pathname !== registro.origem) {
    if (registro.destino === undefined) {
      setRegistro({ ...registro, destino: pathname });
    } else if (pathname !== registro.destino) {
      setRegistro(undefined);
    }
  }

  const aviso = registro?.aviso;
  useEffect(() => {
    if (aviso !== undefined) regiao.current?.focus();
  }, [aviso]);

  return (
    <ContextoAviso.Provider value={anunciar}>
      {aviso === undefined ? null : (
        <div className="px-8 pt-8">
          <div
            // A new notice is a new element, so the focus effect runs again.
            key={`${aviso.mensagem}-${aviso.demandaId ?? ""}`}
            ref={regiao}
            role="group"
            aria-labelledby={idMensagem}
            tabIndex={-1}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-12 border border-line bg-canvas p-4 text-[14.5px] font-bold text-brand"
          >
            <p id={idMensagem}>{aviso.mensagem}</p>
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
