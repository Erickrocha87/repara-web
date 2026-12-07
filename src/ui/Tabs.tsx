"use client";

import { useId, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";

import { cn } from "./cn";

export type TabItem = {
  id: string;
  label: string;
  /** Total shown next to the label (also read by assistive tech). */
  count?: number;
};

export type TabsProps = {
  items: ReadonlyArray<TabItem>;
  value: string;
  onChange: (id: string) => void;
  label: string;
  /** Content of the selected tab. */
  children?: ReactNode;
};

/**
 * Tabs with roving tabindex and arrow/Home/End keys. Activation is manual
 * (WAI-ARIA APG): the arrows and Home/End only move focus; Enter, Space or a
 * click select the tab. This avoids refetching content on every arrow press.
 * If `value` matches no item, the first tab is the tab stop and owns the panel.
 */
export function Tabs({ items, value, onChange, label, children }: TabsProps) {
  const baseId = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  // Index of the tab that last received keyboard focus inside the tablist.
  const [focused, setFocused] = useState<number | null>(null);

  const found = items.findIndex((item) => item.id === value);
  const selectedIndex = found === -1 ? 0 : found;
  const stopIndex = focused !== null && focused < items.length ? focused : selectedIndex;
  const panelOwner = items[selectedIndex];

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (items.length === 0) return;
    let next: number;
    if (event.key === "ArrowRight") next = (index + 1) % items.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + items.length) % items.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = items.length - 1;
    else return;
    event.preventDefault();
    setFocused(next);
    refs.current[next]?.focus();
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    // Focus left the tablist: the selected tab becomes the tab stop again.
    if (!event.currentTarget.contains(event.relatedTarget)) setFocused(null);
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label={label}
        onBlur={onBlur}
        className="flex gap-6 border-b border-line"
      >
        {items.map((item, index) => {
          const selected = index === selectedIndex;
          return (
            <button
              key={item.id}
              ref={(node) => {
                refs.current[index] = node;
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel`}
              tabIndex={index === stopIndex ? 0 : -1}
              onClick={() => onChange(item.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "-mb-px min-h-11 cursor-pointer border-b-2 px-1 py-3 text-[15px] font-bold",
                selected ? "border-brand text-brand-ink" : "border-transparent text-ink-2",
              )}
            >
              {item.label}
              {item.count !== undefined ? (
                <span className="ml-2 rounded-pill bg-soft px-2 py-0.5 text-[13px] tabular-nums">
                  {item.count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      <div
        role="tabpanel"
        id={`${baseId}-panel`}
        aria-labelledby={panelOwner ? `${baseId}-tab-${panelOwner.id}` : undefined}
        tabIndex={0}
      >
        {children}
      </div>
    </div>
  );
}
