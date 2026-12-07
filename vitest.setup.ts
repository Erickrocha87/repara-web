import { cleanup } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach } from "vitest";

// jsdom has no `CSS.escape`, which user-event uses for radio-group navigation.
// Minimal polyfill: backslash-escape everything that is not a plain identifier character.
if (typeof globalThis.CSS === "undefined") {
  Object.defineProperty(globalThis, "CSS", { value: {}, configurable: true });
}
if (typeof globalThis.CSS.escape !== "function") {
  globalThis.CSS.escape = (value: string) =>
    String(value).replace(/[^a-zA-Z0-9_ -￿-]/g, (char) => `\\${char}`);
}

// jsdom has no pointer capture, which Sonner's swipe-to-dismiss calls on pointer down.
if (typeof Element !== "undefined" && typeof Element.prototype.setPointerCapture !== "function") {
  Element.prototype.setPointerCapture = () => {};
  Element.prototype.releasePointerCapture = () => {};
  Element.prototype.hasPointerCapture = () => false;
}

// Without `globals`, Testing Library does not register its own cleanup. Sonner keeps its toasts in
// module state and replays the active ones to a new `Toaster`, so one test's toast would show up in
// the next: dismiss them all.
afterEach(() => {
  cleanup();
  toast.dismiss();
});
