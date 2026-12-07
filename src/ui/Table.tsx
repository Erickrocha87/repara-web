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
    <table className={cn("w-full border-collapse text-left text-[15px]", className)} {...rest}>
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
      className={cn(
        "border-b border-line px-4 text-left font-bold",
        scope === "col"
          ? "h-11 bg-head text-[13px] whitespace-nowrap text-ink-3"
          : "h-16 text-[14.5px] text-ink",
        className,
      )}
      {...rest}
    />
  );
}

export function Td({ className, ...rest }: HTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("h-16 border-b border-line px-4 align-middle", className)} {...rest} />;
}
