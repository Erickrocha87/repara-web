import path from "node:path";

import { defineConfig } from "vitest/config";

import { variaveisAusentes } from "./tests/local/ambiente";
import { SequenciaWd8 } from "./tests/local/sequencia";

const ausentes = variaveisAusentes();
if (ausentes.length > 0) {
  // AC-2: one reason line; every test of the suite is then skipped (`describe.skipIf`).
  console.log(`[wd8] suíte local ignorada: variáveis ausentes: ${ausentes.join(", ")}`);
}

/**
 * Opt-in WD8 suite against the local BE-0 backend (`npm run test:local`; spec
 * `docs/specs/2026-11-28-wd8-ponta-a-ponta-local.md`). Not collected by `vitest.config.ts`.
 * One worker, files in a fixed order, and `isolate: false` so the files of a run share the
 * panel, the scenario and the session registry (`tests/local/contexto.ts`, `cenario.ts`).
 */
export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      // `server-only` throws outside Next's bundler; tests use the empty stub.
      "server-only": path.resolve(
        __dirname,
        "node_modules/next/dist/compiled/server-only/empty.js",
      ),
    },
  },
  test: {
    environment: "node",
    globals: false,
    // The run log is evidence (statuses and booleans only): every test name and the console
    // output of passed tests are kept, whatever reporter the terminal would pick by default.
    silent: false,
    reporters: ["verbose"],
    include: ["tests/local/**/*.local.test.ts"],
    fileParallelism: false,
    isolate: false,
    testTimeout: 300_000,
    hookTimeout: 600_000,
    sequence: { sequencer: SequenciaWd8 },
  },
});
