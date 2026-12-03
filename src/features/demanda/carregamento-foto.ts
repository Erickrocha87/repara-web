"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";

/**
 * Loading policy of the citizen photos shown through the proxy. The proxy may refuse for
 * a moment (`503` while the backend has no free photo slot, `429` at the rate limit) and
 * an `<img>` cannot read the status or `Retry-After`, so every failure is retried later,
 * a few times, before the photo is shown as unavailable. Thumbnails also share a queue
 * that limits how many load at once and how often one may start.
 */

/**
 * Waits before each automatic retry. The first matches the backend's `Retry-After: 5`;
 * together they outlast a one-minute rate limit window.
 */
export const ESPERAS_FOTO_MS: readonly number[] = [5_000, 15_000, 45_000];
/** Random extra wait, so photos refused together do not come back together. */
export const FOLGA_ALEATORIA_MS = 1_000;
/** A request with no `load` or `error` after this long counts as failed (above the proxy's 40 s). */
export const LIMITE_SEM_RESPOSTA_MS = 60_000;
/** Thumbnails loading at once in this tab (the backend serves 8 at once for everybody). */
export const MAX_FOTOS_SIMULTANEAS = 4;
/** How far outside the viewport a thumbnail starts to load. */
const MARGEM_VISIVEL = "200px";

export type Ritmo = {
  /** Grants that may follow one another at once after a quiet period (the first screen). */
  rajada: number;
  /** After the burst, one grant per interval. */
  intervaloMs: number;
  /** Failures in a row, over all thumbnails, that pause the queue. */
  falhasParaPausar: number;
  pausaMs: number;
};

/**
 * Pace of the thumbnails. Each one is a `GET /gestor/imagens/{id}` through the panel server,
 * limited to 300 per minute per session by the backend (spec decision A-16: in api mode the
 * photo route no longer calls `GET /gestor/me`). In any 60 s one tab starts at most
 * `rajada + 60000 / intervaloMs` = 158 thumbnails, retries included, about half of that
 * limit, which leaves room for pages, actions and enlarged pictures. The pause starts above
 * the four attempts of a single broken photo, so one such photo does not stop the others by itself.
 */
export const RITMO_MINIATURAS: Ritmo = {
  rajada: 8,
  intervaloMs: 400,
  falhasParaPausar: 5,
  pausaMs: 15_000,
};

export type FilaDeCarregamento = {
  /** Calls `conceder` when a slot is free. The returned function gives it back (or leaves the queue). */
  pedir(conceder: () => void): () => void;
  /** Outcome of a granted request. Call it before giving the slot back. */
  registrar(carregou: boolean): void;
  /** Forgets the pace history (burst used, failures, pause); slots and waiting requests stay. */
  reiniciarRitmo(): void;
};

/** Without `ritmo` only the number of slots limits the grants. */
export function criarFila(maximo: number, ritmo?: Ritmo): FilaDeCarregamento {
  let ocupadas = 0;
  const espera: (() => void)[] = [];
  const creditoMaximo = ritmo === undefined ? 0 : ritmo.rajada * ritmo.intervaloMs;
  // Time saved up for grants: each one costs `intervaloMs`.
  let credito = creditoMaximo;
  let medidoEm = Date.now();
  let falhasSeguidas = 0;
  let pausadaAte = 0;
  let relogio: ReturnType<typeof setTimeout> | undefined;

  /** Milliseconds until the pace allows the next grant; 0 takes it now. */
  const reservar = (): number => {
    if (ritmo === undefined) return 0;
    const agora = Date.now();
    credito = Math.min(creditoMaximo, credito + Math.max(0, agora - medidoEm));
    medidoEm = agora;
    // A clock set backwards must not stretch the pause.
    pausadaAte = Math.min(pausadaAte, agora + ritmo.pausaMs);
    if (agora < pausadaAte) return pausadaAte - agora;
    if (credito < ritmo.intervaloMs) return ritmo.intervaloMs - credito;
    credito -= ritmo.intervaloMs;
    return 0;
  };

  const avancar = () => {
    clearTimeout(relogio);
    while (ocupadas < maximo && espera.length > 0) {
      const falta = reservar();
      if (falta > 0) {
        // A grant above may have called back into the queue and set a timer already.
        clearTimeout(relogio);
        relogio = setTimeout(avancar, falta);
        return;
      }
      ocupadas += 1;
      espera.shift()?.();
    }
  };

  return {
    pedir(conceder) {
      let concedida = false;
      let encerrada = false;
      const entrada = () => {
        concedida = true;
        conceder();
      };
      espera.push(entrada);
      avancar();
      return () => {
        if (encerrada) return;
        encerrada = true;
        if (concedida) {
          ocupadas -= 1;
        } else {
          const posicao = espera.indexOf(entrada);
          if (posicao >= 0) espera.splice(posicao, 1);
        }
        avancar();
      };
    },
    registrar(carregou) {
      if (ritmo === undefined) return;
      if (carregou) {
        falhasSeguidas = 0;
        return;
      }
      falhasSeguidas += 1;
      if (falhasSeguidas >= ritmo.falhasParaPausar) {
        pausadaAte = Date.now() + ritmo.pausaMs;
        // The pause answers this run: the next one starts from zero.
        falhasSeguidas = 0;
      }
    },
    reiniciarRitmo() {
      credito = creditoMaximo;
      medidoEm = Date.now();
      falhasSeguidas = 0;
      pausadaAte = 0;
      avancar();
    },
  };
}

/** Shared by every thumbnail of the page. */
export const filaDeMiniaturas = criarFila(MAX_FOTOS_SIMULTANEAS, RITMO_MINIATURAS);

/**
 * Reports whether the element is near the viewport, now and on every change, until the
 * returned function is called. Without `IntersectionObserver` it is reported near at once.
 */
function observarVisibilidade(
  elemento: Element | null,
  aoMudar: (perto: boolean) => void,
): () => void {
  if (elemento === null || typeof IntersectionObserver === "undefined") {
    aoMudar(true);
    return () => undefined;
  }
  const observador = new IntersectionObserver(
    (entradas) => {
      // Several changes may arrive together: the last one is the current state.
      const ultima = entradas.at(-1);
      if (ultima !== undefined) aoMudar(ultima.isIntersecting);
    },
    { rootMargin: MARGEM_VISIVEL },
  );
  observador.observe(elemento);
  return () => observador.disconnect();
}

type Estado = {
  /** Grows on every new request; part of the URL so the browser asks again. */
  tentativa: number;
  /** Automatic retries already used since the start or the last manual retry. */
  repeticoes: number;
  fase: "carregando" | "carregada" | "pausa" | "indisponivel";
};

export type CarregamentoDeFoto = {
  /** `undefined` while there must be no `<img>` (not started, waiting a retry or unavailable). */
  src: string | undefined;
  indisponivel: boolean;
  aoCarregar: () => void;
  aoFalhar: () => void;
  tentarDeNovo: () => void;
};

/**
 * State of one picture. With `espera`, the request waits until the element is near the
 * viewport and the queue grants a slot; it leaves the queue if the element moves away
 * while still waiting. Once granted, the slot and the `<img>` stay, wherever the element
 * goes, until `load`, `error` or the watchdog: removing an `<img>` does not reliably abort
 * its request, so an earlier release would let more requests run than there are slots.
 * Without `espera` (the enlarged picture, asked for by the user) it starts at once. In
 * both cases a request that never settles counts as failed.
 *
 * Exception: on unmount, and when `<Activity>` hides the tree, the slot is given back and
 * the `<img>` dropped at once. Hiding runs the effect cleanups, the watchdog included, so
 * a slot kept there could never come back and would stall the shared queue. The browser may
 * still finish those requests, outside the limit; shown again, the picture queues anew.
 */
export function useCarregamentoDeFoto(
  rota: string,
  espera?: { elemento: RefObject<Element | null>; fila: FilaDeCarregamento },
): CarregamentoDeFoto {
  const [estado, setEstado] = useState<Estado>({ tentativa: 0, repeticoes: 0, fase: "carregando" });
  const [concedida, setConcedida] = useState<number | undefined>(undefined);
  const { tentativa, repeticoes, fase } = estado;
  const fila = espera?.fila;
  const elemento = espera?.elemento;

  // Watches the element while the picture is wanted; waits in the queue only while it is near.
  useEffect(() => {
    if (fase !== "carregando" || fila === undefined || elemento === undefined) return;
    let liberar: (() => void) | undefined;
    let iniciada = false;
    // The grant goes away with the slot, so it cannot show an `<img>` later without one.
    const desistir = () => {
      setConcedida(undefined);
      liberar?.();
      liberar = undefined;
    };
    const conceder = () => {
      iniciada = true;
      setConcedida(tentativa);
    };
    const parar = observarVisibilidade(elemento.current, (perto) => {
      if (perto) liberar ??= fila.pedir(conceder);
      // A started request keeps its slot until it settles (the cleanup below).
      else if (!iniciada) desistir();
    });
    return () => {
      parar();
      desistir();
    };
  }, [fase, tentativa, fila, elemento]);

  useEffect(() => {
    if (fase !== "pausa") return;
    const relogio = setTimeout(
      () =>
        setEstado((atual) => ({
          tentativa: atual.tentativa + 1,
          repeticoes: atual.repeticoes + 1,
          fase: "carregando",
        })),
      ESPERAS_FOTO_MS[repeticoes] + Math.random() * FOLGA_ALEATORIA_MS,
    );
    return () => clearTimeout(relogio);
  }, [fase, repeticoes]);

  const mostrar =
    fase === "carregada" || (fase === "carregando" && (fila === undefined || concedida === tentativa));
  const pedindo = fase === "carregando" && mostrar;

  const aoFalhar = useCallback(() => {
    fila?.registrar(false);
    setEstado((atual) => ({
      ...atual,
      fase: atual.repeticoes < ESPERAS_FOTO_MS.length ? "pausa" : "indisponivel",
    }));
  }, [fila]);

  // Watchdog: without it a request that never settles would keep its slot for good.
  useEffect(() => {
    if (!pedindo) return;
    const relogio = setTimeout(aoFalhar, LIMITE_SEM_RESPOSTA_MS);
    return () => clearTimeout(relogio);
  }, [pedindo, tentativa, aoFalhar]);

  return {
    src: !mostrar ? undefined : tentativa === 0 ? rota : `${rota}?tentativa=${tentativa}`,
    indisponivel: fase === "indisponivel",
    aoCarregar: () => {
      fila?.registrar(true);
      setEstado((atual) => ({ ...atual, fase: "carregada" }));
    },
    aoFalhar,
    tentarDeNovo: () =>
      setEstado((atual) => ({ tentativa: atual.tentativa + 1, repeticoes: 0, fase: "carregando" })),
  };
}
