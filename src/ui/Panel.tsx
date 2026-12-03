import { useId, type HTMLAttributes, type ReactNode } from "react";

import { cn } from "./cn";

export type PanelProps = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  /** Visible heading; also names the region. */
  title?: ReactNode;
  headingLevel?: 2 | 3 | 4;
};

export function Panel({ title, headingLevel = 2, className, children, ...rest }: PanelProps) {
  const Heading = `h${headingLevel}` as const;
  const headingId = useId();
  return (
    <section
      aria-labelledby={title ? headingId : undefined}
      className={cn("rounded-14 bg-white p-5 shadow-[inset_0_0_0_1px_var(--color-line)]", className)}
      {...rest}
    >
      {title ? <Heading id={headingId} className="mb-3 text-[16px] font-bold tracking-[-0.01em]">{title}</Heading> : null}
      {children}
    </section>
  );
}
