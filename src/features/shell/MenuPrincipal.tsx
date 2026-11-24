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
};

/**
 * Entries of the side menu. "Mapa" is out of scope (spec A14).
 */
export const ITENS_DO_MENU: readonly ItemDoMenu[] = [
  {
    href: "/demandas",
    rotulo: "Fila de demandas",
    icone: "queue",
    contador: { chave: "demandasNaoEncerradas", descricao: "não encerradas" },
  },
  {
    href: "/revisao",
    rotulo: "Revisão",
    icone: "review",
    contador: { chave: "revisoes", descricao: "para revisar" },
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
      <ul className="flex flex-col gap-1">
        {ITENS_DO_MENU.filter((item) => administrador || item.somenteAdministrador !== true).map((item) => {
          const atual = ativo(pathname, item.href);
          const quantidade = item.contador ? contadores?.[item.contador.chave] : undefined;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={atual ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-10 px-3 py-2.5 text-[14.5px] font-bold",
                  atual ? "bg-brand-tint text-brand-ink" : "text-ink-2 hover:bg-canvas",
                )}
              >
                <Icon name={item.icone} />
                <span className="flex-1">{item.rotulo}</span>
                {item.contador && carregando ? <Skeleton className="h-5 w-7" /> : null}
                {item.contador && quantidade !== undefined ? (
                  <>
                    <span className="tabular-nums">{quantidade}</span>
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
