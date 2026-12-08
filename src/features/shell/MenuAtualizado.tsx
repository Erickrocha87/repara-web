"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import type { Contadores } from "@/server/painel/dominio";

import { lerContadoresDoMenu } from "./actions";
import { MenuPrincipal } from "./MenuPrincipal";

function iguais(a: Contadores | undefined, b: Contadores): boolean {
  return a?.revisoes === b.revisoes && a.demandasNaoEncerradas === b.demandasNaoEncerradas;
}

/**
 * The main menu with counters kept current (decision 11, revised by the owner on 2026-12-07: a
 * new occurrence in review did not show in the "Em revisão" badge). The layout reads the
 * counters only on a full render, which a client navigation does not do. So the counters are
 * read again (`lerContadoresDoMenu`):
 * - on each navigation, so the badge matches the page just opened;
 * - when the tab becomes visible again (the manager comes back to the panel). If a number
 *   changed, the current page is refreshed as well, so the review's "Ocorrência i de N" and
 *   the queue agree with the badge.
 *
 * Never on a timer: every request renews the session's idle time (contract: never poll).
 * One read at a time; a failed read keeps the numbers on screen. New numbers from a layout
 * render (a refresh, or a mutation's revalidation) replace the ones read here.
 */
export function MenuAtualizado({
  contadores,
  administrador = false,
}: {
  contadores?: Contadores;
  administrador?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [estado, setEstado] = useState({ base: contadores, atuais: contadores });
  // State adjusted while rendering (no effect): numbers from a new layout render win.
  if (estado.base !== contadores) setEstado({ base: contadores, atuais: contadores });
  const atuais = estado.base === contadores ? estado.atuais : contadores;

  const atuaisRef = useRef(atuais);
  useEffect(() => {
    atuaisRef.current = atuais;
  });
  const emLeitura = useRef(false);

  /** Reads the counters; `aoMudar` runs when a number differs from the ones on screen. */
  const reler = useCallback(async (aoMudar?: () => void) => {
    if (emLeitura.current) return;
    emLeitura.current = true;
    try {
      const novos = await lerContadoresDoMenu();
      if (novos === undefined) return;
      const mudou = !iguais(atuaisRef.current, novos);
      atuaisRef.current = novos;
      setEstado((anterior) => ({ ...anterior, atuais: novos }));
      if (mudou) aoMudar?.();
    } catch {
      // The action failed to reach the server: keep the numbers on screen.
    } finally {
      emLeitura.current = false;
    }
  }, []);

  // On each navigation; not on the first render (the layout has just read them). A ref of the
  // last path, not a "first run" flag, so a double effect run in development reads nothing.
  const caminhoLido = useRef(pathname);
  useEffect(() => {
    if (caminhoLido.current === pathname) return;
    caminhoLido.current = pathname;
    void reler();
  }, [pathname, reler]);

  useEffect(() => {
    function aoVoltar(): void {
      if (document.visibilityState === "visible") void reler(() => router.refresh());
    }
    document.addEventListener("visibilitychange", aoVoltar);
    return () => document.removeEventListener("visibilitychange", aoVoltar);
  }, [reler, router]);

  return <MenuPrincipal contadores={atuais} administrador={administrador} />;
}
