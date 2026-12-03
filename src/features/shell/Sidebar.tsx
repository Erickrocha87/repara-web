import { Suspense } from "react";

import type { Gestor } from "@/server/painel/dominio";
import type { PainelRepositorio } from "@/server/painel/portas";
import { MarcaRepara } from "@/ui/MarcaRepara";

import { GestorBadge } from "./GestorBadge";
import { MenuComContadores } from "./MenuComContadores";
import { MenuPrincipal } from "./MenuPrincipal";
import { SairButton } from "./SairButton";

/**
 * Side bar of the panel (268 px on desktop, spec "Design tokens"): brand with the agency name,
 * menu with counters (skeletons while they load), and the manager with an icon "Sair".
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
      className="sticky top-0 flex h-screen w-(--width-sidebar) shrink-0 flex-col gap-7 border-r border-line bg-white px-3.5 py-5"
    >
      <div className="flex items-center gap-2.5 px-2 py-1">
        <MarcaRepara />
        <div className="flex min-w-0 flex-col">
          <p className="text-[17px] font-extrabold tracking-[-0.025em] text-ink">Repara</p>
          <p className="truncate text-[12.5px] text-ink-3">{orgao}</p>
        </div>
      </div>

      <div className="flex-1">
        <Suspense fallback={<MenuPrincipal carregando administrador={administrador} />}>
          <MenuComContadores repositorio={repositorio} administrador={administrador} />
        </Suspense>
      </div>

      <div className="flex items-center gap-2.5 border-t border-line px-2 pt-3 pb-1">
        <GestorBadge gestor={gestor} />
        <SairButton compacto />
      </div>
    </aside>
  );
}
