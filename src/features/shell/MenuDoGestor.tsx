"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useFormStatus } from "react-dom";

import { sair } from "@/features/entrar/actions";
import type { Gestor } from "@/server/painel/dominio";
import { cn } from "@/ui/cn";
import { Icon } from "@/ui/Icon";

import { AvatarDoGestor } from "./AvatarDoGestor";
import { ROTULO_DO_PAPEL } from "./GestorBadge";

const CLASSE_ITEM =
  "flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-[8px] px-3 text-left text-[15px] font-semibold text-ink outline-none hover:bg-hover focus-visible:bg-hover";

function ItemSair() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      role="menuitem"
      aria-disabled={pending || undefined}
      aria-busy={pending || undefined}
      className={CLASSE_ITEM}
    >
      <Icon name="logout" size={16} className="text-ink-2" />
      {pending ? "Saindo…" : "Sair"}
    </button>
  );
}

/**
 * The signed-in manager at the right of the top bar (owner decision 2026-12-04): avatar (the
 * profile photo, or the initials), name, role and a chevron; it opens the account menu with
 * "Meu perfil" and "Sair" (AC-9: still a form posting the `sair` Server Action). Menu button
 * pattern: opening focuses the first item; ArrowDown/ArrowUp move between items, Home/End to the
 * ends; Escape closes it and returns the focus; a click outside or Tab closes it.
 */
export function MenuDoGestor({
  gestor,
  orgao,
}: {
  gestor: Pick<Gestor, "nome" | "papel" | "fotoVersao">;
  orgao: string;
}) {
  const id = useId();
  const idMenu = `${id}-menu`;
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!aberto) return;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    function fora(evento: PointerEvent) {
      if (!raiz.current?.contains(evento.target as Node)) setAberto(false);
    }
    document.addEventListener("pointerdown", fora);
    return () => document.removeEventListener("pointerdown", fora);
  }, [aberto]);

  function aoTeclarNoMenu(evento: KeyboardEvent<HTMLDivElement>) {
    const itens = Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
    const atual = itens.indexOf(document.activeElement as HTMLElement);
    const mover = (indice: number) => {
      evento.preventDefault();
      itens[(indice + itens.length) % itens.length]?.focus();
    };
    if (evento.key === "ArrowDown") mover(atual + 1);
    else if (evento.key === "ArrowUp") mover(atual - 1);
    else if (evento.key === "Home") mover(0);
    else if (evento.key === "End") mover(itens.length - 1);
    else if (evento.key === "Escape") {
      evento.preventDefault();
      setAberto(false);
      botao.current?.focus();
    } else if (evento.key === "Tab") {
      setAberto(false);
    }
  }

  return (
    <div ref={raiz} className="relative">
      <button
        ref={botao}
        type="button"
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={idMenu}
        aria-label={`Conta: ${gestor.nome}, ${ROTULO_DO_PAPEL[gestor.papel]}`}
        onClick={() => setAberto((atual) => !atual)}
        onKeyDown={(evento) => {
          if (evento.key === "ArrowDown" && !aberto) {
            evento.preventDefault();
            setAberto(true);
          }
        }}
        className={cn(
          "flex h-11 cursor-pointer items-center gap-2.5 rounded-12 py-0 pr-2.5 pl-1 text-left hover:bg-hover",
          aberto ? "bg-hover" : undefined,
        )}
      >
        <AvatarDoGestor nome={gestor.nome} fotoVersao={gestor.fotoVersao} tamanho={36} />
        <span aria-hidden="true" className="flex max-w-[200px] min-w-0 flex-col leading-[1.2]">
          <span className="truncate text-[14.5px] font-bold text-ink">{gestor.nome}</span>
          <span className="text-[12.5px] text-ink-3">{ROTULO_DO_PAPEL[gestor.papel]}</span>
        </span>
        <Icon
          name="down"
          size={16}
          className={cn("text-ink-3 transition-transform motion-reduce:transition-none", aberto ? "rotate-180" : undefined)}
        />
      </button>

      <div
        ref={menu}
        id={idMenu}
        role="menu"
        aria-label="Conta"
        hidden={!aberto}
        onKeyDown={aoTeclarNoMenu}
        className="absolute top-[52px] right-0 z-[1100] w-[260px] rounded-12 bg-white p-1.5 shadow-[0_1px_2px_rgba(22,32,29,0.12),0_12px_32px_-12px_rgba(22,32,29,0.35)] ring-1 ring-line"
      >
        <div className="mb-1.5 flex flex-col gap-0.5 border-b border-line px-3 pt-2.5 pb-3">
          <p className="truncate text-[15px] font-bold text-ink">{gestor.nome}</p>
          <p className="text-[13px] text-ink-3">
            {ROTULO_DO_PAPEL[gestor.papel]} · {orgao}
          </p>
        </div>
        <Link href="/perfil" role="menuitem" className={CLASSE_ITEM} onClick={() => setAberto(false)}>
          <Icon name="user" size={16} className="text-ink-2" />
          Meu perfil
        </Link>
        <form action={sair}>
          <ItemSair />
        </form>
      </div>
    </div>
  );
}
