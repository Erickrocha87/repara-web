import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";

import { cn } from "./cn";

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

const CONTROL_CLASSES =
  "w-full rounded-10 border bg-white px-3 py-2.5 text-[15px] text-ink disabled:opacity-50";

/** Control props win over caller props; a caller's aria-describedby is appended, not replaced. */
function withExtra(control: ControlProps, extra: string | undefined): ControlProps {
  const merged = [control["aria-describedby"], extra].filter(Boolean).join(" ");
  return { ...control, "aria-describedby": merged || undefined };
}

export function Field({ label, hint, error, className, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ");
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-[14px] font-bold">
        {label}
      </label>
      {children({
        id,
        "aria-describedby": describedBy || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {hint ? (
        <p id={hintId} className="text-[13.5px] text-ink-3">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} role="alert" className="text-[13.5px] font-semibold text-warn">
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
  return (
    <Field label={label} hint={hint} error={error} className={fieldClassName}>
      {(control) => (
        <input
          {...rest}
          {...withExtra(control, extraDescribedBy)}
          className={cn(CONTROL_CLASSES, error ? "border-warn" : "border-line-2", className)}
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

/** Labelled native select. */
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
        <select
          {...rest}
          {...withExtra(control, extraDescribedBy)}
          className={cn(CONTROL_CLASSES, error ? "border-warn" : "border-line-2", className)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
