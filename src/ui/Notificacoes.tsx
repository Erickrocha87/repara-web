"use client";

import { toast, Toaster } from "sonner";

import { Icon } from "./Icon";

// Sonner (ADR-015) draws and stacks the toasts and owns their live region; the look is ours, in
// utility classes (`unstyled`), so no theme of the library leaks in. The base classes carry no
// colour: each type adds its own, because `cn`-style joining would let two colours fight.
const BASE =
  "flex w-full items-center gap-3 rounded-12 px-4 py-3 text-white shadow-[0_12px_32px_-12px_rgba(16,32,28,0.45)]";

/**
 * Where the toasts appear (top right, over the content). Mounted once in the root layout, so every
 * screen has it, the Entrar screen included. Screens call `avisarSucesso` and `avisarFalha`.
 */
export function Notificacoes() {
  return (
    <Toaster
      position="top-right"
      offset={24}
      duration={3200}
      visibleToasts={3}
      theme="light"
      containerAriaLabel="Notificações"
      closeButton
      icons={{
        success: <Icon name="check" size={16} />,
        error: <Icon name="alert" size={16} />,
        close: <Icon name="close" size={14} />,
      }}
      toastOptions={{
        unstyled: true,
        closeButtonAriaLabel: "Fechar aviso",
        classNames: {
          toast: BASE,
          success: "bg-brand",
          error: "bg-erro",
          icon: "flex size-7 shrink-0 items-center justify-center rounded-full bg-white/20",
          content: "flex min-w-0 flex-1 flex-col gap-0.5",
          // Sonner renders it first; `order-last` puts it at the right end.
          closeButton:
            "order-last -mr-1.5 flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/80 hover:bg-white/15 hover:text-white focus-visible:outline-white",
          title: "text-[15px] font-bold",
          description: "text-[13.5px] text-white/85",
        },
      }}
    />
  );
}

type Opcoes = {
  descricao?: string;
  /** Same id replaces the toast on screen instead of stacking a new one. */
  id?: string;
  /** Milliseconds on screen; the `Toaster` default otherwise. */
  duracao?: number;
};

/** A title reads as a label: the sentence-final period of an app message is dropped. */
function semPontoFinal(titulo: string): string {
  return titulo.replace(/\.$/, "");
}

/** Green confirmation ("Número da demanda 3229 copiado"). */
export function avisarSucesso(titulo: string, { descricao, id, duracao }: Opcoes = {}) {
  toast.success(semPontoFinal(titulo), { description: descricao, id, duration: duracao });
}

/** Red notice for something that did not work ("Sua sessão expirou"). */
export function avisarFalha(titulo: string, { descricao, id, duracao }: Opcoes = {}) {
  toast.error(semPontoFinal(titulo), { description: descricao, id, duration: duracao });
}
