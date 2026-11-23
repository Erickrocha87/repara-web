import type { HTMLAttributes, ReactNode, TableHTMLAttributes, ThHTMLAttributes } from "react";

import { cn } from "./cn";

/** Data table primitives; headers must declare `scope` (AC-29). */
export function Table({
  caption,
  className,
  children,
  ...rest
}: TableHTMLAttributes<HTMLTableElement> & { caption: ReactNode }) {
  return (
    <table className={cn("w-full border-collapse text-left text-[14.5px]", className)} {...rest}>
      <caption className="sr-only">{caption}</caption>
      {children}
    </table>
  );
}

export function Th({
  scope,
  className,
  ...rest
}: Omit<ThHTMLAttributes<HTMLTableCellElement>, "scope"> & {
  scope: "col" | "row";
}) {
  return (
    <th
      scope={scope}
      className={cn("border-b border-line px-3 py-2.5 text-[13.5px] font-bold text-ink-3", className)}
      {...rest}
    />
  );
}

export function Td({ className, ...rest }: HTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("border-b border-line px-3 py-3 align-middle", className)} {...rest} />;
}
