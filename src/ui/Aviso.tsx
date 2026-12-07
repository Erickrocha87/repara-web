import type { HTMLAttributes, ReactNode } from "react";

import { cn } from "./cn";
import { Icon, type IconName } from "./Icon";

export type AvisoVariante = "neutro" | "info" | "ok" | "erro";

const VARIANTES: Readonly<Record<AvisoVariante, { classes: string; icone: IconName }>> = {
  neutro: { classes: "bg-white text-ink shadow-[inset_0_0_0_1px_var(--color-line)]", icone: "lock" },
  info: { classes: "bg-info-bg text-info-ink", icone: "info" },
  ok: { classes: "bg-brand-tint text-brand-ink", icone: "check" },
  erro: { classes: "bg-erro-bg text-erro-ink", icone: "alert" },
};

/**
 * Note block of the design (`.note`, `.note-info`, `.note-ok`, `.err`). Presentation only: callers
 * keep their own roles (`role="alert"`, `role="status"`, focused groups named by
 * `aria-labelledby`); this component adds no live region. The icon is decorative and the text
 * always carries the meaning.
 */
export function Aviso({
  variante = "neutro",
  icone,
  className,
  children,
  ...rest
}: {
  variante?: AvisoVariante;
  /** Overrides the variant's default icon. */
  icone?: IconName;
  className?: string;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, "className" | "children">) {
  const visual = VARIANTES[variante];
  return (
    <div
      className={cn(
        "flex items-start gap-3 rounded-14 px-4 py-3.5 text-[15.5px] leading-[1.45]",
        visual.classes,
        className,
      )}
      {...rest}
    >
      <Icon name={icone ?? visual.icone} size={20} className="mt-px shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
