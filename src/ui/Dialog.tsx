"use client";

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";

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

function OpenDialog({ onClose, title, children, footer, className }: Omit<DialogProps, "open">) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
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
      className={cn(
        "m-auto w-[min(560px,92vw)] rounded-18 bg-white p-0 text-ink shadow-[0_30px_80px_-20px_rgba(0,0,0,0.45)] backdrop:bg-[rgba(22,32,29,0.42)]",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-3 px-6 pt-6">
        <h2 id={titleId} className="text-[21px] font-extrabold tracking-[-0.025em]">
          {title}
        </h2>
        <button
          type="button"
          aria-label="Fechar"
          onClick={onClose}
          className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-9 text-ink-2 hover:bg-canvas hover:text-ink"
        >
          <Icon name="close" />
        </button>
      </div>
      <div className="px-6 pt-5 pb-6">{children}</div>
      {footer ? (
        <div className="flex justify-end gap-3 border-t border-line px-6 py-4">{footer}</div>
      ) : null}
    </dialog>
  );
}
