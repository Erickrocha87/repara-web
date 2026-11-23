import type { InputHTMLAttributes, ReactNode } from "react";

import { cn } from "./cn";

export type RadioCardProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "title"> & {
  title: ReactNode;
  description?: ReactNode;
};

/**
 * Selectable card backed by a real radio input (arrow keys and the group
 * semantics come from the browser). Selection is also shown by a thicker border.
 */
export function RadioCard({ title, description, className, ...rest }: RadioCardProps) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-12 border bg-white p-4",
        "border-line-2 has-[:checked]:border-2 has-[:checked]:border-brand has-[:checked]:bg-brand-tint",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand",
        "has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
        className,
      )}
    >
      <input type="radio" className="mt-1 accent-brand" {...rest} />
      <span className="flex flex-col">
        <span className="text-[15px] font-bold">{title}</span>
        {description ? <span className="text-[13.5px] text-ink-3">{description}</span> : null}
      </span>
    </label>
  );
}
