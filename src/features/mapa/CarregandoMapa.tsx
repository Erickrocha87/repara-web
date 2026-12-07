import { LoadingRegion, Skeleton } from "@/ui/Skeleton";

/** Loading state of the map: heading plus skeletons of the filters, the map and the side panel. */
export function CarregandoMapa() {
  return (
    <main className="flex h-[calc(100dvh-var(--altura-banner,0px)-4rem)] flex-col gap-5 px-10 pt-7 pb-10">
      <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.03em] text-ink">Mapa de demandas</h1>
      <LoadingRegion label="Carregando o mapa…" className="flex flex-1 flex-col gap-4">
        <Skeleton className="h-[38px] w-[560px] rounded-pill" />
        <div className="flex flex-1 gap-5">
          <Skeleton className="flex-1 rounded-14" />
          <Skeleton className="w-[360px] rounded-14" />
        </div>
      </LoadingRegion>
    </main>
  );
}
