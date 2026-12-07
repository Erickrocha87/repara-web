"use client";

import { useState } from "react";

import { cn } from "@/ui/cn";

import { iniciais } from "./GestorBadge";

/** The URL of the signed-in manager's photo; the version only changes the URL when the photo does. */
export function urlDaFoto(fotoVersao: string): string {
  return `/api/perfil/foto?v=${encodeURIComponent(fotoVersao)}`;
}

/**
 * The signed-in manager's avatar: the profile photo when there is one (served by the panel's own
 * route, never the backend), otherwise, or when it fails to load, the initials. Decorative: the
 * name is always said next to it.
 */
export function AvatarDoGestor({
  nome,
  fotoVersao,
  tamanho = 36,
  previa,
}: {
  nome: string;
  fotoVersao?: string | undefined;
  tamanho?: number;
  /** A local preview (object URL) shown while an upload runs. */
  previa?: string | undefined;
}) {
  const [falhou, setFalhou] = useState<string | undefined>(undefined);
  const src = previa ?? (fotoVersao !== undefined && falhou !== fotoVersao ? urlDaFoto(fotoVersao) : undefined);
  const estilo = { width: tamanho, height: tamanho };
  if (src !== undefined) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- a private, session-bound image: no optimizer.
      <img
        src={src}
        alt=""
        aria-hidden="true"
        width={tamanho}
        height={tamanho}
        style={estilo}
        onError={() => setFalhou(fotoVersao)}
        className="shrink-0 rounded-full bg-brand-tint object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      style={{ ...estilo, fontSize: Math.round(tamanho * 0.36) }}
      className={cn("flex shrink-0 items-center justify-center rounded-full bg-brand-tint font-extrabold text-brand-ink")}
    >
      {iniciais(nome)}
    </span>
  );
}
