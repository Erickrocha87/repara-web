"use client";

import type { ButtonHTMLAttributes } from "react";

import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "text";
export type ButtonSize = "md" | "sm" | "lg";

// Design "btn" classes (refinada.css): md 44 px, sm 38 px, lg 52 px; secondary has an inset ring;
// "text" is the quiet action (38 px) used on occurrence cards.
const VARIANTS: Readonly<Record<ButtonVariant, string>> = {
  primary: "bg-brand text-white hover:bg-brand-hover",
  secondary:
    "bg-white text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-hover hover:shadow-[inset_0_0_0_1px_var(--color-ctl)]",
  ghost: "bg-transparent text-ink-2 hover:bg-soft hover:text-ink",
  danger: "bg-white text-erro shadow-[inset_0_0_0_1px_var(--color-erro)] hover:bg-erro-bg",
  text: "bg-transparent text-ink-2 hover:bg-soft hover:text-ink",
};

const SIZES: Readonly<Record<ButtonSize, string>> = {
  md: "min-h-11 rounded-10 px-[18px] text-[15px]",
  sm: "min-h-[38px] rounded-10 px-3.5 text-[14.5px]",
  lg: "min-h-[52px] rounded-10 px-[22px] text-[16px]",
};

// Disabled look of the design: soft fill, ink-3 text, no ring (never color alone: the cursor and
// aria-disabled say it too).
const DESATIVADO = "cursor-not-allowed bg-soft text-ink-3 shadow-none hover:bg-soft";
// The quiet "text" variant stays transparent when disabled (board `.btn-t[aria-disabled]`).
const DESATIVADO_TEXTO = "cursor-not-allowed bg-transparent text-ink-3 shadow-none hover:bg-transparent";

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
        "inline-flex items-center justify-center gap-2 font-bold whitespace-nowrap transition-[background-color,box-shadow] duration-150 ease-out",
        variant === "text"
          ? "min-h-[38px] rounded-10 px-3 text-[14.5px]"
          : SIZES[size ?? "md"],
        // The variant colors are left out when it looks disabled, so no two utilities fight.
        softDisabled && !pending
          ? variant === "text"
            ? DESATIVADO_TEXTO
            : DESATIVADO
          : cn(
              "cursor-pointer disabled:cursor-not-allowed aria-disabled:cursor-progress",
              variant === "text"
                ? "disabled:bg-transparent disabled:text-ink-3 disabled:shadow-none disabled:hover:bg-transparent"
                : "disabled:bg-soft disabled:text-ink-3 disabled:shadow-none disabled:hover:bg-soft",
              VARIANTS[variant],
            ),
        pending && "aria-disabled:opacity-70",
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
