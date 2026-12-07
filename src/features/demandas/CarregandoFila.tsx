import { LoadingRegion, Skeleton } from "@/ui/Skeleton";

/**
 * Loading state of the queue (spec AC-16): the page heading plus skeleton rows, a
 * `status` region with pt-BR text. Fallback of the page's Suspense.
 */
export function CarregandoFila() {
  return (
    <main className="flex flex-col gap-[18px] px-9 pt-7 pb-8">
      <div className="flex flex-wrap items-end gap-4">
        <div className="flex flex-[1_1_360px] flex-col gap-1">
          <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.03em] text-balance text-ink">
            Fila de demandas
          </h1>
        </div>
        <Skeleton className="h-[46px] w-[380px] max-w-full rounded-10!" />
      </div>
      <LoadingRegion label="Carregando as demandas…" className="flex flex-col gap-[18px]">
        <div className="flex items-center gap-2.5">
          <Skeleton className="h-11 w-[300px] rounded-12!" />
          <Skeleton className="h-[38px] w-[150px] rounded-pill!" />
          <Skeleton className="h-[38px] w-40 rounded-pill!" />
        </div>
        <div className="overflow-hidden rounded-14 bg-white shadow-[inset_0_0_0_1px_var(--color-line)]">
          <div className="flex h-11 items-center border-b border-line bg-head px-4">
            <Skeleton className="h-[11px] w-16" />
          </div>
          {Array.from({ length: 6 }, (_, indice) => (
            <div key={indice} className="flex h-16 items-center gap-6 border-b border-line px-4 last:border-b-0">
              <Skeleton className="h-[18px] w-7" />
              <Skeleton className="size-[34px] rounded-10!" />
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="ml-6 h-[13px] w-40" />
              <Skeleton className="ml-auto h-7 w-[120px] rounded-pill!" />
            </div>
          ))}
        </div>
      </LoadingRegion>
    </main>
  );
}
