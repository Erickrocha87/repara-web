import type { ReactNode } from "react";

import { Button } from "./Button";
import { cn } from "./cn";
import { Icon, type IconName } from "./Icon";

export function EmptyState({
  title,
  description,
  action,
  icon,
  className,
}: {
  /** Optional decorative icon shown above the title. */
  icon?: IconName;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-2 rounded-14 bg-white px-6 py-10 text-center shadow-[inset_0_0_0_1px_var(--color-line)]",
        className,
      )}
    >
      {icon ? (
        <span aria-hidden="true" className="mb-1 flex size-12 items-center justify-center rounded-14 bg-soft text-ink-2">
          <Icon name={icon} size={24} />
        </span>
      ) : null}
      <p className="text-[17px] font-bold">{title}</p>
      {description ? <p className="max-w-[44ch] text-[15px] text-ink-2">{description}</p> : null}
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
        "flex flex-col items-center gap-2 rounded-14 bg-white px-6 py-10 text-center shadow-[inset_0_0_0_1px_var(--color-line)]",
        className,
      )}
    >
      <span aria-hidden="true" className="mb-1 flex size-12 items-center justify-center rounded-full bg-erro-bg text-erro">
        <Icon name="alert" size={24} />
      </span>
      <p className="text-[17px] font-bold text-erro">{title}</p>
      {description ? <p className="max-w-[44ch] text-[15px] text-ink-2">{description}</p> : null}
      {onRetry ? (
        <Button variant="primary" onClick={onRetry} className="mt-2">
          <Icon name="redo" size={18} />
          {retryLabel}
        </Button>
      ) : null}
    </div>
  );
}
