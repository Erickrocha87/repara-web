import { sessaoOuTela } from "@/features/shell/sessao-ou-tela";

/**
 * Placeholder until the fila de demandas is built (T8). No data here. It calls
 * the DAL itself (`sessaoOuTela` wraps `getGestorAtual`): the layout is not
 * re-rendered on client navigations, so it is never the only check. Server
 * Component: the page mounts it behind Suspense (`cacheComponents`).
 */
export async function FilaDemandas() {
  const resultado = await sessaoOuTela();
  if (!resultado.ok) return resultado.tela;
  return (
    <main className="p-8">
      <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">
        Fila de demandas
      </h1>
    </main>
  );
}
