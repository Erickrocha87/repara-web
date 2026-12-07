import { LoadingRegion, Skeleton } from "@/ui/Skeleton";

/** Loading state of the demanda detail (spec AC-28): a `status` region with skeleton blocks. Fallback of the page's Suspense. */
export function CarregandoDemanda() {
  return (
    <main className="flex flex-col gap-5 px-9 pt-7 pb-8">
      <LoadingRegion label="Carregando a demanda…" className="flex flex-col gap-5">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-14 w-96" />
        <Skeleton className="h-[84px] w-full" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex flex-col gap-3.5">
            <Skeleton className="h-64 w-full" />
            <Skeleton className="h-64 w-full" />
          </div>
          <div className="flex flex-col gap-3.5">
            <Skeleton className="h-52 w-full" />
            <Skeleton className="h-44 w-full" />
          </div>
        </div>
      </LoadingRegion>
    </main>
  );
}
