import { Suspense } from "react";

import type { Gestor } from "@/server/painel/dominio";
import type { PainelRepositorio } from "@/server/painel/portas";
import { MarcaRepara } from "@/ui/MarcaRepara";

import { MenuComContadores } from "./MenuComContadores";
import { MenuPrincipal } from "./MenuPrincipal";

/**
 * Side bar of the panel (248 px on desktop): the brand cell, 64 px like the top bar so one line runs
 * under both (owner decision 2026-12-04), then the menu with counters (skeletons while they load).
 * The manager and "Sair" moved to the top bar (`MenuDoGestor`); the role still picks the menu.
 */
export function Sidebar({
  gestor,
  repositorio,
  orgao = "Painel da prefeitura",
}: {
  gestor: Pick<Gestor, "nome" | "papel">;
  repositorio: PainelRepositorio;
  /** Agency name (`PAINEL_NOME_ORGAO`). */
  orgao?: string;
}) {
  const administrador = gestor.papel === "ADMINISTRADOR";
  return (
    <aside
      aria-label="Barra lateral"
      className="sticky top-[var(--altura-banner,0px)] flex h-[calc(100vh-var(--altura-banner,0px))] w-(--width-sidebar) shrink-0 flex-col overflow-y-auto border-r border-line bg-white"
    >
      <div className="flex h-16 shrink-0 items-center gap-[11px] border-b border-line px-5">
        <MarcaRepara size={38} />
        <div className="flex min-w-0 flex-col">
          <p className="text-[20px] leading-[1.1] font-extrabold tracking-[-0.03em] text-ink">Repara</p>
          <p className="truncate text-[12.5px] text-ink-3">{orgao}</p>
        </div>
      </div>

      <div className="flex-1 px-3.5 pt-4 pb-[22px]">
        <Suspense fallback={<MenuPrincipal carregando administrador={administrador} />}>
          <MenuComContadores repositorio={repositorio} administrador={administrador} />
        </Suspense>
      </div>

    </aside>
  );
}
