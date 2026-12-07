import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/ui/cn";
import { Icon, type IconName } from "@/ui/Icon";
import { MarcaRepara } from "@/ui/MarcaRepara";

/**
 * The one pattern of the panel's error screens (design "Repara — telas de erro", approved
 * 2026-12-05): a card with an icon (its colour says the kind, the words say what happened), a
 * title that explains, one sentence of what to do and a way out. `PaginaDeErro` is the whole
 * screen with the brand on top, for a person outside the panel (no session, wrong role, unknown
 * address); `AreaDeErro` centres the card inside the panel's content, menu beside it.
 * App-owned pt-BR text only: never a server message or an internal detail.
 */

type Tom = "neutro" | "info" | "erro" | "atencao";

const TONS: Readonly<Record<Tom, string>> = {
  neutro: "bg-soft text-ink-2",
  info: "bg-info-bg text-info-ink",
  erro: "bg-erro-bg text-erro-ink",
  atencao: "bg-situacao-aberta-bg text-situacao-aberta-fg",
};

/** A link that looks like the primary button. */
export const CLASSE_LINK_PRIMARIO =
  "inline-flex min-h-12 items-center rounded-10 bg-brand px-[22px] text-[16px] font-bold text-white hover:bg-brand-hover";

export function CartaoDeErro({
  tom,
  icone,
  titulo,
  texto,
  acoes,
  rodape,
  children,
}: {
  tom: Tom;
  icone: IconName;
  titulo: string;
  texto: ReactNode;
  acoes?: ReactNode;
  rodape?: ReactNode;
  /** Between the text and the actions (a status line). */
  children?: ReactNode;
}) {
  return (
    <div
      role="alert"
      className="flex w-full max-w-[520px] flex-col gap-5 rounded-18 border border-line bg-white p-8 shadow-[0_24px_48px_-28px_rgba(16,32,28,0.25)] sm:p-10"
    >
      <div className={cn("flex size-14 items-center justify-center rounded-16", TONS[tom])}>
        <Icon name={icone} size={28} />
      </div>
      <div className="flex flex-col gap-2.5">
        <h1 className="text-[28px] leading-[1.15] font-extrabold tracking-[-0.03em] text-balance text-ink sm:text-[30px]">
          {titulo}
        </h1>
        <p className="text-[16.5px] leading-[1.55] text-ink-2">{texto}</p>
      </div>
      {children}
      {acoes === undefined ? null : <div className="flex flex-wrap items-center gap-3">{acoes}</div>}
      {rodape === undefined ? null : (
        <div className="border-t border-line pt-4 text-[13.5px] leading-[1.5] text-ink-3">{rodape}</div>
      )}
    </div>
  );
}

/** Whole screen: the brand on top, the card in the middle. */
export function PaginaDeErro({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="flex items-center gap-3 px-6 py-6 sm:px-10 sm:py-7">
        <MarcaRepara size={36} />
        <div className="flex flex-col">
          <span className="text-[19px] font-extrabold tracking-[-0.02em] text-ink">Repara</span>
          <span className="text-[13px] text-ink-3">Painel da prefeitura</span>
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center px-6 pb-20">{children}</main>
    </div>
  );
}

/** Inside the panel: the card centred in the content area. */
export function AreaDeErro({ children }: { children: ReactNode }) {
  return <main className="flex flex-1 items-start justify-center px-6 py-16 sm:items-center">{children}</main>;
}

const CLASSE_LINK_DISCRETO =
  "inline-flex min-h-12 items-center rounded-10 px-[18px] text-[15.5px] font-semibold text-ink-2 hover:bg-soft hover:text-ink";

/** "Voltar para a fila": the way out of an error screen. `discreto` beside a primary action. */
export function LinkParaAFila({
  texto = "Ir para a fila de demandas",
  discreto = false,
}: {
  texto?: string;
  discreto?: boolean;
}) {
  return (
    <Link href="/demandas" className={discreto ? CLASSE_LINK_DISCRETO : CLASSE_LINK_PRIMARIO}>
      {texto}
    </Link>
  );
}
