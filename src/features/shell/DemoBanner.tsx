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
      className="sticky top-0 z-50 bg-warn px-4 py-2 text-center text-sm font-bold text-white"
    >
      Ambiente de demonstração: dados fictícios
    </div>
  );
}
