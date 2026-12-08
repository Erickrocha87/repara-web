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

import { cn } from "@/ui/cn";
import { Icon } from "@/ui/Icon";

/**
 * Notice of the review decisions (spec AC-27). After a decision the screen moves to the next
 * item, so the notice cannot live in the item: it lives here, in the layout of `/revisao`, which
 * stays mounted across the navigation. The review uses it when another manager already decided
 * (a decision of the user's own is a green toast, `avisarSucesso`) and takes focus: a focused group is the one announcement, so it is
 * not also a live region. The group is named by its message (`aria-labelledby`), so the
 * announcement carries the text and not a bare label. A decision that ended in a demanda adds
 * the link "Ver demanda {id}".
 *
 * The notice belongs to the move it announces: it is shown on the item the screen moves to and is
 * dropped as soon as the user goes to yet another item, so a stale notice never sits on a
 * different item. It remembers the path it was announced from (`origem`) and the path it belongs
 * to (`destino`): the first different path it is shown on, or `origem` itself when the move stays
 * on the same path (the only item at `/revisao`).
 *
 * The notice follows the design `.note-info` (info tint, icon); an unknown outcome of a decision (WD7) is an `alerta` (error-tinted like `AvisosOcorrencias`, same announcement). It
 * announces no move: it belongs to the path the user is on when it arrives, and is dropped on the
 * first other path.
 */

export type AvisoRevisao = {
  mensagem: string;
  /** The demanda the occurrence ended up in; absent when someone else had decided. */
  demandaId?: number;
  /** Not a decision: shown in the error tint, on the current path only. */
  alerta?: true;
};

/** `origem` absent: an alert not yet bound to the current path. */
type Registro = { aviso: AvisoRevisao; origem: string | undefined; destino: string | undefined };

/** `proximo` is the path the screen moves to after announcing. */
type Anunciar = (aviso: AvisoRevisao, proximo?: string) => void;

const ContextoAviso = createContext<Anunciar | undefined>(undefined);

/** Announces a notice; a no-op outside `AvisosRevisao`. */
export function useAnunciarRevisao(): Anunciar {
  const anunciar = useContext(ContextoAviso);
  return anunciar ?? (() => undefined);
}

export function AvisosRevisao({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const idMensagem = useId();
  const [registro, setRegistro] = useState<Registro | undefined>(undefined);
  const regiao = useRef<HTMLDivElement>(null);

  // Announced before the navigation, so `pathname` is still the item being decided.
  const anunciar = useCallback<Anunciar>(
    (aviso, proximo) =>
      setRegistro({
        aviso,
        // An alert is bound while rendering: the caller's path may be stale after the request.
        origem: aviso.alerta ? undefined : pathname,
        destino: proximo === pathname ? pathname : undefined,
      }),
    [pathname],
  );

  // State adjusted while rendering (no effect, no flash of the stale notice): the first path
  // different from the origin is where the notice belongs (unless the move stays on the origin,
  // already recorded as the destination); any other path after that drops it.
  if (registro !== undefined && registro.origem === undefined) {
    setRegistro({ ...registro, origem: pathname, destino: pathname });
  } else if (registro !== undefined && pathname !== registro.origem) {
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
        <div className="px-10 pt-7">
          <div
            // A new notice is a new element, so the focus effect runs again.
            key={`${aviso.mensagem}-${aviso.demandaId ?? ""}`}
            ref={regiao}
            role="group"
            aria-labelledby={idMensagem}
            tabIndex={-1}
            className={cn(
              "flex items-start gap-3 rounded-14 px-4 py-3.5 text-[15.5px] leading-[1.45] font-bold",
              aviso.alerta ? "bg-erro-bg text-erro-ink" : "bg-info-bg text-info-ink",
            )}
          >
            <Icon name={aviso.alerta ? "alert" : "info"} size={20} className="mt-px shrink-0" />
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1">
              <p id={idMensagem}>{aviso.mensagem}</p>
              {aviso.demandaId === undefined ? null : (
                <Link href={`/demandas/${aviso.demandaId}`} prefetch={false} className="underline">
                  Ver demanda {aviso.demandaId}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
      {children}
    </ContextoAviso.Provider>
  );
}
