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
        "flex cursor-pointer items-start gap-3.5 rounded-12 bg-white px-4 py-3.5 hover:bg-[#FAFBFA]",
        "shadow-[inset_0_0_0_1px_var(--color-line-2)] has-[:checked]:bg-[#F6FBF8] has-[:checked]:shadow-[inset_0_0_0_2px_var(--color-brand)]",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand",
        "has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50",
        className,
      )}
    >
      <input
        type="radio"
        className="mt-px size-5 shrink-0 cursor-pointer appearance-none rounded-full bg-white shadow-[inset_0_0_0_2px_var(--color-line-2)] checked:bg-[radial-gradient(circle,var(--color-brand)_0_5px,white_5.5px)] checked:shadow-[inset_0_0_0_2px_var(--color-brand)] focus-visible:outline-none"
        {...rest}
      />
      <span className="flex flex-1 flex-col gap-[3px]">
        <span className="text-[15.5px] font-bold">{title}</span>
        {description ? <span className="text-[13.5px] leading-[1.45] text-ink-3">{description}</span> : null}
      </span>
    </label>
  );
}
