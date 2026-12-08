import { cn } from "./cn";
import { Icon } from "./Icon";

/**
 * An info icon with a tooltip: shown on hover and on keyboard focus (the icon is a focusable
 * button named by the text, so a screen reader reads it without the visual bubble).
 *
 * `alinhamento`: `centro` centres the bubble on the icon; `fim` aligns its right edge with the
 * icon's, for an icon near the right edge of the screen (a centred bubble would stick out).
 */
export function Dica({
  texto,
  alinhamento = "centro",
  className,
}: {
  texto: string;
  alinhamento?: "centro" | "fim";
  className?: string;
}) {
  return (
    <span className={cn("group relative inline-flex", className)}>
      <button
        type="button"
        aria-label={texto}
        className="flex size-7 cursor-help items-center justify-center rounded-pill text-ink-3 hover:bg-soft hover:text-ink"
      >
        <Icon name="info" size={16} />
      </button>
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute bottom-full z-10 mb-1.5 rounded-10 bg-ink px-2.5 py-1.5 text-[12.5px] font-semibold whitespace-nowrap text-white tabular-nums opacity-0 shadow-md transition-opacity group-focus-within:opacity-100 group-hover:opacity-100",
          alinhamento === "fim" ? "right-0" : "left-1/2 -translate-x-1/2",
        )}
      >
        {texto}
      </span>
    </span>
  );
}
