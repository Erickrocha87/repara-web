import type { ButtonHTMLAttributes } from "react";

import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

const VARIANTS: Readonly<Record<ButtonVariant, string>> = {
  primary: "bg-brand text-white hover:bg-brand-ink",
  secondary: "bg-white text-ink border border-line-2 hover:bg-canvas",
  ghost: "bg-transparent text-ink-2 hover:bg-canvas",
  danger: "bg-white text-warn border border-warn hover:bg-canvas",
};

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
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
        "inline-flex items-center justify-center gap-2 rounded-10 px-4 py-2.5 text-[14.5px] font-bold",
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
