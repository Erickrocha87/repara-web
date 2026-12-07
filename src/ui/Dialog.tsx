"use client";

import { useEffect, useId, useRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";

import { cn } from "./cn";
import { Icon } from "./Icon";

const FOCUSABLE =
  'a[href], button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])';

/** Tabbable descendants: not disabled, not hidden, not `tabindex="-1"`. */
function focusables(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (element) =>
      !(element as HTMLButtonElement).disabled &&
      element.getAttribute("tabindex") !== "-1" &&
      element.closest("[hidden]") === null,
  );
}

export type DialogProps = {
  open: boolean;
  /** Called on Esc, on the close button and on backdrop click. */
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  /** Width in px, capped at the viewport (default 560). Goes through one CSS variable, so callers never add a second width class. */
  largura?: number;
  /**
   * "tela": full viewport on a dark surface with its own header (title, optional `subtitulo`,
   * close button named `rotuloFechar`); the children fill the rest. Same focus trap, Esc and
   * focus return as the default modal. `largura`, `footer` and `className` do not apply.
   */
  variante?: "padrao" | "tela";
  subtitulo?: ReactNode;
  /** Accessible name of the close button (default "Fechar"). */
  rotuloFechar?: string;
  className?: string;
};

/**
 * Modal built on the native `<dialog>`: labelled by its title, focus trapped,
 * Esc closes, focus goes back to the element that had it before opening.
 *
 * Limitation: jsdom (tests) does not implement `showModal`/`close`, so the unit
 * tests exercise the fallback path (`open` attribute, manual Tab trap and Esc via
 * keydown/cancel events). The native top-layer, inertness of the page behind and
 * `::backdrop` are browser behavior and are not covered by the unit tests.
 */
export function Dialog({ open, ...rest }: DialogProps) {
  return open ? <OpenDialog {...rest} /> : null;
}

function OpenDialog({
  onClose,
  title,
  children,
  footer,
  largura = 560,
  variante = "padrao",
  subtitulo,
  rotuloFechar = "Fechar",
  className,
}: Omit<DialogProps, "open">) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const tela = variante === "tela";
  // A backdrop click only closes when the press also started on the backdrop,
  // so dragging a text selection out of the dialog does not dismiss it.
  const pressStartedOnBackdrop = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    (focusables(dialog)[0] ?? dialog).focus();
    return () => {
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      // The trigger may have been removed while the dialog was open.
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const items = focusables(event.currentTarget);
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      // Native Esc fires `cancel`; route it through onClose so state stays in the parent.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onMouseDown={(event) => {
        pressStartedOnBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        const startedOnBackdrop = pressStartedOnBackdrop.current;
        pressStartedOnBackdrop.current = false;
        if (startedOnBackdrop && event.target === event.currentTarget) onClose();
      }}
      style={tela ? undefined : ({ "--largura-dialogo": `${largura}px` } as CSSProperties)}
      className={
        tela
          ? "m-0 flex h-dvh max-h-none w-screen max-w-none flex-col overflow-auto bg-tela p-0 text-white backdrop:bg-tela"
          : cn(
              "m-auto w-[min(var(--largura-dialogo),94vw)] rounded-16 bg-white p-0 text-ink shadow-[0_24px_64px_-16px_rgba(16,24,21,0.45)] backdrop:bg-[rgba(16,24,21,0.5)]",
              className,
            )
      }
    >
      {tela ? (
        <>
          <div className="flex min-h-[72px] flex-none flex-wrap items-center gap-x-4 gap-y-2 border-b border-tela-linha px-7 py-3">
            <h2 id={titleId} className="text-[19px] font-extrabold">
              {title}
            </h2>
            {subtitulo ? <p className="text-[15px] text-tela-texto">{subtitulo}</p> : null}
            <button
              type="button"
              aria-label={rotuloFechar}
              onClick={onClose}
              className="ml-auto flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/16 text-white transition-colors hover:bg-white/28 focus-visible:outline-white! motion-reduce:transition-none"
            >
              <Icon name="close" />
            </button>
          </div>
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </>
      ) : (
        <>
          <div className="flex items-start justify-between gap-3 px-6 pt-6">
            <h2 id={titleId} className="text-[23px] font-extrabold tracking-[-0.025em]">
              {title}
            </h2>
            <button
              type="button"
              aria-label={rotuloFechar}
              onClick={onClose}
              className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-10 text-ink-2 hover:bg-soft hover:text-ink"
            >
              <Icon name="close" />
            </button>
          </div>
          <div className="px-6 pt-5 pb-6">{children}</div>
          {footer ? (
            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-line px-6 py-4">{footer}</div>
          ) : null}
        </>
      )}
    </dialog>
  );
}
