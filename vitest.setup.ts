import { cleanup } from "@testing-library/react";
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

// Without `globals`, Testing Library does not register its own cleanup.
afterEach(() => {
  cleanup();
});
