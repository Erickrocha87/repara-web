import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Without `globals`, Testing Library does not register its own cleanup.
afterEach(() => {
  cleanup();
});
