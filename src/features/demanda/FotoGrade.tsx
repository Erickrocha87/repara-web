"use client";

import { useRef, useState } from "react";

import { Button } from "@/ui/Button";
import { cn } from "@/ui/cn";
import { Dialog } from "@/ui/Dialog";

import { filaDeMiniaturas, useCarregamentoDeFoto } from "./carregamento-foto";

/**
 * Thumbnails of one occurrence (spec AC-18). The pictures come only from the photo proxy
 * (`/api/fotos/{id}`, same origin, session required); there is no remote URL and no
 * `next/image` (its optimizer would cache citizen photos on the server disk, spec "Fotos
 * de cidadãos"), so a plain `<img>` is used on purpose. Each opens enlarged in an
 * accessible dialog. Thumbnails load a few at a time, at a limited pace, when near the
 * viewport (one already loading is not dropped on scroll-away); one that fails is retried
 * later and only then shows "Foto indisponível", which can be clicked to try again (see
 * `carregamento-foto.ts`). No `loading="lazy"`: the
 * queue already waits for the viewport, and a lazy image the browser puts off would keep
 * its slot.
 */

type Variante = "linha" | "grade" | "compacta";

const TAMANHOS: Readonly<Record<Variante, string>> = {
  linha: "h-[120px] w-[176px]",
  grade: "h-[120px] w-full",
  compacta: "h-[84px] w-[120px]",
};

const rotaDaFoto = (id: string): string => `/api/fotos/${encodeURIComponent(id)}`;

function Miniatura({
  id,
  numero,
  data,
  aoAmpliar,
  rotuloAmpliar,
  variante,
}: {
  id: string;
  /** Position in the occurrence, from 1. */
  numero: number;
  data: string;
  aoAmpliar: () => void;
  /** Accessible name of the thumbnail button; the default is "Ampliar foto N do relato de …". */
  rotuloAmpliar?: string;
  variante: Variante;
}) {
  const grade = variante === "grade";
  const item = useRef<HTMLLIElement>(null);
  const { src, indisponivel, aoCarregar, aoFalhar, tentarDeNovo } = useCarregamentoDeFoto(
    rotaDaFoto(id),
    { elemento: item, fila: filaDeMiniaturas },
  );

  return (
    <li ref={item} className={grade ? "min-w-0" : undefined}>
      {/* One button in every state: the dialog gives focus back to it on close, and a
          replaced element would lose that focus. */}
      <button
        type="button"
        // Starts with the visible text, so it can be asked for by what is on screen.
        aria-label={
          indisponivel
            ? `Foto indisponível. Tentar de novo: foto ${numero} do relato de ${data}`
            : (rotuloAmpliar ?? `Ampliar foto ${numero} do relato de ${data}`)
        }
        onClick={indisponivel ? tentarDeNovo : aoAmpliar}
        className={
          indisponivel
            ? cn(TAMANHOS[variante], "flex cursor-pointer flex-col items-center justify-center gap-1 rounded-10 bg-canvas p-2 text-center text-[12.5px] text-ink-3 shadow-[inset_0_0_0_1px_var(--color-line)]")
            : cn(TAMANHOS[variante], "flex cursor-pointer items-center justify-center overflow-hidden rounded-10 bg-line-2 hover:outline-2 hover:outline-offset-2 hover:outline-foco")
        }
      >
        {indisponivel ? (
          <>
            <span>Foto indisponível</span>
            <span className="font-bold underline">Tentar de novo</span>
          </>
        ) : src === undefined ? (
          <span className="p-2 text-center text-[12.5px] text-ink-3">Carregando foto…</span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- spec "Fotos de cidadãos": same-origin proxy, next/image forbidden
          <img
            key={src}
            src={src}
            alt={`Foto ${numero} do relato de ${data}`}
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={aoCarregar}
            onError={aoFalhar}
            className="size-full object-cover"
          />
        )}
      </button>
      {/* Always mounted: only a change inside an existing live region is announced. */}
      <span aria-live="polite" className="sr-only">
        {indisponivel ? `Foto ${numero} do relato de ${data} indisponível.` : ""}
      </span>
    </li>
  );
}

/** The enlarged picture. Asked for by the user, so it does not wait in the thumbnail queue. */
function Ampliada({ id }: { id: string }) {
  const area = useRef<HTMLDivElement>(null);
  const { src, indisponivel, aoCarregar, aoFalhar, tentarDeNovo } = useCarregamentoDeFoto(
    rotaDaFoto(id),
  );

  function pedirDeNovo() {
    // The button goes away: focus stays in the dialog, so Esc and Tab keep working.
    area.current?.closest("dialog")?.focus();
    tentarDeNovo();
  }

  return (
    // Stays mounted, so the change from loading to unavailable is announced.
    <div ref={area} aria-live="polite">
      {indisponivel ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-[14.5px] text-ink-2">Foto indisponível.</p>
          <Button onClick={pedirDeNovo}>Tentar de novo</Button>
        </div>
      ) : src === undefined ? (
        <p className="text-[14.5px] text-ink-2">Carregando foto…</p>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- spec "Fotos de cidadãos": same-origin proxy, next/image forbidden
        <img
          key={src}
          src={src}
          // Decorative on purpose: the dialog title already names the photo.
          alt=""
          referrerPolicy="no-referrer"
          onLoad={aoCarregar}
          onError={aoFalhar}
          className="mx-auto max-h-[70vh] w-auto max-w-full object-contain"
        />
      )}
    </div>
  );
}

export function FotoGrade({
  fotos,
  data,
  variante = "linha",
  comparar,
}: {
  fotos: readonly { id: string }[];
  /** Date of the report, already formatted; part of the alt text. */
  data: string;
  /**
   * "linha": 176×120 thumbnails in a row (review); "compacta": 120×84 in a row (demanda cards, so a
   * long list stays short); "grade": three columns, 120 px tall (review: one row for 3 photos).
   */
  variante?: Variante;
  /**
   * When set, a thumbnail does not open the enlarged dialog: it calls `aoAbrir` (the review's photo
   * comparison) and is named by `rotulo(número)`.
   */
  comparar?: { aoAbrir: (indice: number) => void; rotulo: (numero: number) => string };
}) {
  const grade = variante === "grade";
  const [aberta, setAberta] = useState<number | undefined>(undefined);
  const aberto = aberta === undefined ? undefined : fotos[aberta];

  return (
    <>
      <ul className={grade ? "grid grid-cols-3 gap-2" : variante === "compacta" ? "flex flex-wrap gap-2" : "flex flex-wrap gap-2.5"}>
        {fotos.map((foto, indice) => (
          <Miniatura
            key={foto.id}
            id={foto.id}
            numero={indice + 1}
            data={data}
            aoAmpliar={() => (comparar === undefined ? setAberta(indice) : comparar.aoAbrir(indice))}
            rotuloAmpliar={comparar?.rotulo(indice + 1)}
            variante={variante}
          />
        ))}
      </ul>

      <Dialog
        open={comparar === undefined && aberto !== undefined}
        onClose={() => setAberta(undefined)}
        title={aberta === undefined ? "" : `Foto ${aberta + 1} do relato de ${data}`}
        largura={900}
      >
        {aberto === undefined ? null : <Ampliada key={aberto.id} id={aberto.id} />}
      </Dialog>
    </>
  );
}
