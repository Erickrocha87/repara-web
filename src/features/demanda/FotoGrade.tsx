"use client";

import { useState } from "react";

import { Dialog } from "@/ui/Dialog";

/**
 * Thumbnails of one occurrence (spec AC-18). The pictures come only from the photo proxy
 * (`/api/fotos/{id}`, same origin, session required); there is no remote URL and no
 * `next/image` (its optimizer would cache citizen photos on the server disk, spec "Fotos
 * de cidadãos"), so a plain `<img>` is used on purpose. Each opens enlarged in an
 * accessible dialog. A photo that fails to load shows "Foto indisponível" instead of a
 * broken image.
 */

const rotaDaFoto = (id: string): string => `/api/fotos/${encodeURIComponent(id)}`;

export function FotoGrade({
  fotos,
  data,
}: {
  fotos: readonly { id: string }[];
  /** Date of the report, already formatted; part of the alt text. */
  data: string;
}) {
  const [aberta, setAberta] = useState<number | undefined>(undefined);
  const [quebradas, setQuebradas] = useState<ReadonlySet<string>>(new Set());

  const marcarQuebrada = (id: string) => setQuebradas((atual) => new Set(atual).add(id));
  const alt = (indice: number) => `Foto ${indice + 1} do relato de ${data}`;
  const aberto = aberta === undefined ? undefined : fotos[aberta];

  return (
    <>
      <ul className="flex flex-wrap gap-2">
        {fotos.map((foto, indice) => (
          <li key={foto.id}>
            {/* The button stays mounted even when the picture breaks: the dialog gives focus
                back to it on close, and a replaced element would lose that focus. */}
            {quebradas.has(foto.id) ? (
              <button
                type="button"
                aria-disabled="true"
                aria-label={`Foto ${indice + 1} do relato de ${data} indisponível`}
                className="flex h-24 w-24 cursor-not-allowed items-center justify-center rounded-10 border border-line bg-canvas p-2 text-center text-[12.5px] text-ink-3"
              >
                Foto indisponível
              </button>
            ) : (
              <button
                type="button"
                aria-label={`Ampliar foto ${indice + 1} do relato de ${data}`}
                onClick={() => setAberta(indice)}
                className="cursor-pointer overflow-hidden rounded-10 border border-line"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- spec "Fotos de cidadãos": same-origin proxy, next/image forbidden */}
                <img
                  src={rotaDaFoto(foto.id)}
                  alt={alt(indice)}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => marcarQuebrada(foto.id)}
                  className="h-24 w-24 object-cover"
                />
              </button>
            )}
          </li>
        ))}
      </ul>

      <Dialog
        open={aberto !== undefined}
        onClose={() => setAberta(undefined)}
        title={aberta === undefined ? "" : alt(aberta)}
        className="w-[min(900px,94vw)]"
      >
        {aberto === undefined ? null : quebradas.has(aberto.id) ? (
          <p className="text-[14.5px] text-ink-2">Foto indisponível.</p>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- spec "Fotos de cidadãos": same-origin proxy, next/image forbidden
          <img
            src={rotaDaFoto(aberto.id)}
            // Decorative on purpose: the dialog title already names the photo.
            alt=""
            referrerPolicy="no-referrer"
            onError={() => marcarQuebrada(aberto.id)}
            className="mx-auto max-h-[70vh] w-auto max-w-full object-contain"
          />
        )}
      </Dialog>
    </>
  );
}
