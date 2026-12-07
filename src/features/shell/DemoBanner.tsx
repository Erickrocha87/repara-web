import type { PainelModo } from "@/server/config";

/**
 * Fixed notice shown on every panel page in demo mode (spec AC-2). Renders
 * nothing in `api` mode. It is a static note, not a live status message, and
 * uses the `warn` token (not the "Aberta" situation colors).
 */
export function DemoBanner({ modo }: { modo: PainelModo }) {
  if (modo !== "demo") return null;
  return (
    <div
      role="note"
      // Fixed 36px (`--altura-banner` in the shell) so the side bar can subtract it from the viewport.
      className="sticky top-0 z-50 flex h-9 items-center justify-center bg-warn px-4 text-center text-sm font-bold text-white"
    >
      Ambiente de demonstração: dados fictícios
    </div>
  );
}
