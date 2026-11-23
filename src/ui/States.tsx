import type { ReactNode } from "react";

import { Button } from "./Button";
import { cn } from "./cn";

export function EmptyState({
  title,
  description,
  action,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 rounded-14 border border-dashed border-line-2 bg-white px-6 py-10 text-center",
        className,
      )}
    >
      <p className="text-[16px] font-bold">{title}</p>
      {description ? <p className="text-[14.5px] text-ink-2">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}

/**
 * Error block. `title` and `description` must be app-owned pt-BR text, never
 * a server message or stack (AC-28).
 */
export function ErrorState({
  title = "Não foi possível carregar.",
  description,
  onRetry,
  retryLabel = "Tentar novamente",
  className,
}: {
  title?: ReactNode;
  description?: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center gap-2 rounded-14 border border-line-2 bg-white px-6 py-10 text-center",
        className,
      )}
    >
      <p className="text-[16px] font-bold text-warn">{title}</p>
      {description ? <p className="text-[14.5px] text-ink-2">{description}</p> : null}
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry} className="mt-2">
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
