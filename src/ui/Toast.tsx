import { cn } from "./cn";

export type ToastMessage = { id: string; text: string };

/**
 * Live region for transient confirmations ("Situação alterada para X.").
 * Render it once and keep it mounted so screen readers pick up new messages.
 */
export function ToastRegion({
  messages,
  className,
}: {
  messages: ReadonlyArray<ToastMessage>;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="false"
      className={cn("fixed right-6 bottom-6 flex flex-col gap-2", className)}
    >
      {messages.map((message) => (
        <p
          key={message.id}
          className="rounded-12 bg-ink px-4 py-3 text-[14.5px] font-semibold text-white shadow-lg"
        >
          {message.text}
        </p>
      ))}
    </div>
  );
}
