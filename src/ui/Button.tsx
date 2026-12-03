"use client";

import type { ButtonHTMLAttributes } from "react";

import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "text";
export type ButtonSize = "md" | "sm" | "lg";

// Design "btn" classes (Servidor.dc.html): primary/secondary are 42 px with an inset ring;
// "text" is the compact header action (34 px) used on occurrence cards.
const VARIANTS: Readonly<Record<ButtonVariant, string>> = {
  primary: "bg-brand text-white hover:bg-brand-ink",
  secondary: "bg-white text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-canvas",
  ghost: "bg-transparent text-ink-2 hover:bg-canvas hover:text-ink",
  danger: "bg-white text-warn shadow-[inset_0_0_0_1px_var(--color-warn)] hover:bg-canvas",
  text: "bg-transparent text-ink-2 hover:bg-canvas hover:text-ink",
};

const SIZES: Readonly<Record<ButtonSize, string>> = {
  md: "min-h-[42px] rounded-11 px-4 text-[14.5px]",
  sm: "min-h-9 rounded-10 px-3.5 text-[14px]",
  lg: "min-h-12 rounded-11 px-4 text-[15.5px]",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** While true the button stays focusable (aria-disabled), shows a spinner, announces the busy state and ignores clicks (blocks double submits). */
  pending?: boolean;
  /**
   * Looks and acts disabled (aria-disabled, dimmed, clicks ignored) but stays in the tab order,
   * so focus is not lost when a button becomes unavailable while it has focus.
   */
  softDisabled?: boolean;
};

export function Button({
  variant = "secondary",
  size,
  pending = false,
  softDisabled = false,
  disabled,
  type = "button",
  className,
  children,
  onClick,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      aria-disabled={pending || softDisabled || undefined}
      aria-busy={pending || undefined}
      className={cn(
        "inline-flex items-center justify-center gap-2 font-bold whitespace-nowrap",
        variant === "text"
          ? "min-h-[34px] rounded-9 px-2.5 text-[13.5px] font-semibold"
          : SIZES[size ?? "md"],
        softDisabled && !pending
          ? "cursor-not-allowed opacity-50"
          : "cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-progress aria-disabled:opacity-70",
        VARIANTS[variant],
        className,
      )}
      {...rest}
      onClick={(event) => {
        // Not `disabled`, so keyboard focus is kept; the click is blocked here instead.
        if (pending || softDisabled) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
    >
      {pending ? (
        <>
          <span
            aria-hidden="true"
            className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
          <span className="sr-only">Enviando…</span>
        </>
      ) : null}
      {children}
    </button>
  );
}
