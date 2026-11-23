import { LoadingRegion, Skeleton } from "@/ui/Skeleton";

/**
 * Loading state of the queue (spec AC-16): the page heading plus skeleton rows, a
 * `status` region with pt-BR text. Fallback of the page's Suspense.
 */
export function CarregandoFila() {
  return (
    <main className="flex flex-col gap-6 p-8">
      <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">Fila de demandas</h1>
      <LoadingRegion label="Carregando as demandas…" className="flex flex-col gap-3">
        <Skeleton className="h-11 w-full" />
        {Array.from({ length: 6 }, (_, indice) => (
          <Skeleton key={indice} className="h-14 w-full" />
        ))}
      </LoadingRegion>
    </main>
  );
}
