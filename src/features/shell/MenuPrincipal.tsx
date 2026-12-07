"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import type { Contadores } from "@/server/painel/dominio";
import { cn } from "@/ui/cn";
import { Icon, type IconName } from "@/ui/Icon";
import { Skeleton } from "@/ui/Skeleton";

type ItemDoMenu = {
  href: string;
  rotulo: string;
  icone: IconName;
  /** Counter shown beside the label, when the backend gives one. */
  contador?: { chave: keyof Contadores; descricao: string };
  /** Shown only to an administrator (the page checks the role again; this is navigation only). */
  somenteAdministrador?: boolean;
  /** The counter is a call to action (design "nav-badge"): a brand pill with white text when above zero. */
  destaque?: boolean;
};

/** Entries of the side menu, as in the design: queue, review, map; then the admin entries. */
export const ITENS_DO_MENU: readonly ItemDoMenu[] = [
  {
    href: "/demandas",
    rotulo: "Fila de demandas",
    icone: "queue",
    // No counter (owner, 2026-12-04): the queue itself shows its totals.
  },
  {
    href: "/revisao",
    rotulo: "Em revisão",
    icone: "review",
    contador: { chave: "revisoes", descricao: "para revisar" },
    destaque: true,
  },
  {
    href: "/mapa",
    rotulo: "Mapa",
    icone: "map",
  },
  {
    href: "/admin/servidores",
    rotulo: "Servidores",
    icone: "user",
    somenteAdministrador: true,
  },
];

function ativo(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * Main navigation. Client Component only for `usePathname` (current page). It
 * receives plain numbers, never a repository or a token. `carregando` shows
 * skeletons in place of the counters; without `contadores` (backend failure) the
 * entries show no number rather than an error.
 */
export function MenuPrincipal({
  contadores,
  carregando = false,
  administrador = false,
}: {
  contadores?: Contadores;
  carregando?: boolean;
  /** Whether the manager is an administrator: only then the admin entries appear. */
  administrador?: boolean;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label="Principal" aria-busy={carregando || undefined}>
      <ul className="flex flex-col gap-0.5">
        {ITENS_DO_MENU.filter((item) => administrador || item.somenteAdministrador !== true).map((item) => {
          const atual = ativo(pathname, item.href);
          const quantidade = item.contador ? contadores?.[item.contador.chave] : undefined;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={atual ? "page" : undefined}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-10 px-3 text-[15px]",
                  atual
                    ? "bg-brand-tint font-bold text-brand-ink"
                    : "font-semibold text-ink-2 hover:bg-hover hover:text-ink",
                )}
              >
                <Icon name={item.icone} size={20} />
                <span className="flex-1">{item.rotulo}</span>
                {item.contador && carregando ? <Skeleton className="h-5 w-7" /> : null}
                {item.contador && quantidade !== undefined ? (
                  <>
                    <span
                      className={cn(
                        "tabular-nums",
                        item.destaque && quantidade > 0
                          ? "flex h-[22px] min-w-6 items-center justify-center rounded-pill bg-brand px-[7px] text-[12.5px] font-extrabold text-white"
                          : cn("text-[13.5px] font-bold", atual ? "text-brand-ink" : "text-ink-3"),
                      )}
                    >
                      {quantidade}
                    </span>
                    <span className="sr-only">{item.contador.descricao}</span>
                  </>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
