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
      className={cn("h-11 border-b border-line px-4 text-[13px] font-semibold whitespace-nowrap text-ink-3", className)}
      {...rest}
    />
  );
}

export function Td({ className, ...rest }: HTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("h-[60px] border-b border-line px-4 align-middle", className)} {...rest} />;
}
