"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";

import type { Gestor } from "@/server/painel/dominio";

import { MenuDoGestor } from "./MenuDoGestor";
import { CONTEXTO_DA_TRILHA, trilhaDoCaminho } from "./trilha";

/**
 * Top bar of the panel (owner decision 2026-12-04): 64 px, the height of the brand cell of the
 * side bar, with one line under both. The trail of the page on the left, from the path: neutral,
 * with only the current page in bold ink and a hover on the links back; the manager's account menu
 * on the right.
 */
export function BarraDoTopo({ gestor, orgao }: { gestor: Pick<Gestor, "nome" | "papel" | "fotoVersao">; orgao: string }) {
  const trilha = trilhaDoCaminho(usePathname());
  return (
    <header className="sticky top-[var(--altura-banner,0px)] z-[1100] flex h-16 shrink-0 items-center gap-4 border-b border-line bg-white px-10">
      <nav aria-label="Trilha" className="min-w-0 flex-1">
        <ol className="flex min-w-0 items-center gap-2.5 text-[15px] text-ink-3">
          <li className="shrink-0">{CONTEXTO_DA_TRILHA}</li>
          {trilha.map((passo) => (
            <Fragment key={passo.rotulo}>
              <li aria-hidden="true" className="text-line-2">
                /
              </li>
              {passo.href === undefined ? (
                <li aria-current="page" className="truncate font-bold text-ink tabular-nums">
                  {passo.rotulo}
                </li>
              ) : (
                <li className="shrink-0">
                  <Link
                    href={passo.href}
                    className="-mx-1.5 inline-flex min-h-8 items-center rounded-[8px] px-1.5 hover:bg-hover hover:text-brand-ink"
                  >
                    {passo.rotulo}
                  </Link>
                </li>
              )}
            </Fragment>
          ))}
        </ol>
      </nav>
      <MenuDoGestor gestor={gestor} orgao={orgao} />
    </header>
  );
}
