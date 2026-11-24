import { Suspense } from "react";

import type { Gestor } from "@/server/painel/dominio";
import type { PainelRepositorio } from "@/server/painel/portas";

import { GestorBadge } from "./GestorBadge";
import { MenuComContadores } from "./MenuComContadores";
import { MenuPrincipal } from "./MenuPrincipal";
import { SairButton } from "./SairButton";

/**
 * Side bar of the panel (268 px on desktop, spec "Design tokens"): brand, menu
 * with counters (skeletons while they load), the manager and "Sair".
 */
export function Sidebar({
  gestor,
  repositorio,
}: {
  gestor: Pick<Gestor, "nome" | "papel">;
  repositorio: PainelRepositorio;
}) {
  const administrador = gestor.papel === "ADMINISTRADOR";
  return (
    <aside
      aria-label="Barra lateral"
      className="sticky top-0 flex h-screen w-(--width-sidebar) shrink-0 flex-col gap-6 border-r border-line bg-white p-4"
    >
      <div className="px-2 pt-2">
        <p className="text-[20px] font-extrabold tracking-[-0.03em] text-brand-ink">Repara</p>
        <p className="text-[13.5px] text-ink-3">Painel do servidor</p>
      </div>

      <div className="flex-1">
        <Suspense fallback={<MenuPrincipal carregando administrador={administrador} />}>
          <MenuComContadores repositorio={repositorio} administrador={administrador} />
        </Suspense>
      </div>

      <div className="flex flex-col gap-3 border-t border-line pt-4">
        <GestorBadge gestor={gestor} />
        <SairButton />
      </div>
    </aside>
  );
}
