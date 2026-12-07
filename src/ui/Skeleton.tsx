import type { ReactNode } from "react";

import { cn } from "./cn";

/** Placeholder block for a loading region (decorative, hidden from assistive tech). */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("animate-pulse rounded-9 bg-soft motion-reduce:animate-none", className)} />;
}

/** Wraps skeletons and announces the loading state once. */
export function LoadingRegion({
  label = "Carregando…",
  className,
  children,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
