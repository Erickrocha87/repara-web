import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";

import { cn } from "./cn";
import { Icon } from "./Icon";

export type ControlProps = {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
};

export type FieldProps = {
  label: ReactNode;
  hint?: ReactNode;
  /** Field-level error text (pt-BR, app-owned). Announced via aria-describedby. */
  error?: ReactNode;
  className?: string;
  /** Receives the props that tie the control to its label, hint and error. */
  children: (control: ControlProps) => ReactNode;
};

// Design ".field": 48 px, inset `ctl` ring, 2 px `foco` ring on focus, 2 px `erro` ring when invalid.
// The ring is an inset shadow and is the focus indicator, so the global focus outline is turned off
// (two rings, one inset and one offset, looked broken).
const CONTROL_CLASSES =
  "min-h-12 w-full rounded-10 bg-white py-2 pl-3.5 text-[16px] text-ink placeholder:text-ink-3 disabled:opacity-50";
const ANEL_NORMAL =
  "shadow-[inset_0_0_0_1px_var(--color-ctl)] hover:shadow-[inset_0_0_0_1px_var(--color-ink-2)] focus:shadow-[inset_0_0_0_2px_var(--color-foco)] focus-visible:outline-none";
const ANEL_INVALIDO = "shadow-[inset_0_0_0_2px_var(--color-erro)]";

/**
 * Classes of the 48 px ring field, for a control that cannot go through `TextField` (the password
 * input with its toggle button). `direita` is the right padding utility, so no two paddings fight.
 */
export function classesDoControle(invalido: boolean, direita = "pr-3.5"): string {
  return cn(CONTROL_CLASSES, direita, invalido ? ANEL_INVALIDO : ANEL_NORMAL);
}

/**
 * Control props win over caller props; a caller's aria-describedby is appended, not replaced. An
 * absent `aria-invalid` is left out (not set to undefined) so the caller's own value survives.
 */
function withExtra(control: ControlProps, extra: string | undefined): Partial<ControlProps> {
  const { "aria-invalid": invalido, ...resto } = control;
  const merged = [control["aria-describedby"], extra].filter(Boolean).join(" ");
  return {
    ...resto,
    "aria-describedby": merged || undefined,
    ...(invalido ? { "aria-invalid": invalido } : {}),
  };
}

export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[14.5px] font-bold">
        {label}
      </label>
      {children({
        id,
        "aria-describedby": describedBy || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {hint ? (
        <p id={hintId} className="text-[14px] leading-[1.45] text-ink-3">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-[13.5px] font-semibold text-erro">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export type TextFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  fieldClassName?: string;
};

/** Labelled text input (label, hint and error wired for assistive tech). */
export function TextField({
  label,
  hint,
  error,
  fieldClassName,
  className,
  "aria-describedby": extraDescribedBy,
  ...rest
}: TextFieldProps) {
  // The ring also follows a caller's own aria-invalid (a field flagged without text of its own).
  const invalido = Boolean(error) || rest["aria-invalid"] === true || rest["aria-invalid"] === "true";
  return (
    <Field label={label} hint={hint} error={error} className={fieldClassName}>
      {(control) => (
        <input
          {...rest}
          {...withExtra(control, extraDescribedBy)}
          className={cn(classesDoControle(invalido), className)}
        />
      )}
    </Field>
  );
}

export type SelectOption = { value: string; label: string };

export type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "id" | "children"> & {
  label: ReactNode;
  options: ReadonlyArray<SelectOption>;
  hint?: ReactNode;
  error?: ReactNode;
  fieldClassName?: string;
};

/**
 * Labelled native select. The browser's arrow is hidden (`appearance-none`) and the panel's
 * chevron is drawn instead, as on the queue filters: the native one sat against the edge.
 */
export function Select({
  label,
  options,
  hint,
  error,
  fieldClassName,
  className,
  "aria-describedby": extraDescribedBy,
  ...rest
}: SelectProps) {
  return (
    <Field label={label} hint={hint} error={error} className={fieldClassName}>
      {(control) => (
        <span className="relative block">
          <select
            {...rest}
            {...withExtra(control, extraDescribedBy)}
            className={cn(classesDoControle(Boolean(error), "pr-11"), "cursor-pointer appearance-none", className)}
          >
            {options.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <Icon
            name="down"
            size={18}
            className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-ink-2"
          />
        </span>
      )}
    </Field>
  );
}
