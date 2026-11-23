import { LoadingRegion, Skeleton } from "@/ui/Skeleton";

/** Loading state of the demanda detail (spec AC-28): a `status` region with skeleton blocks. Fallback of the page's Suspense. */
export function CarregandoDemanda() {
  return (
    <main className="flex flex-col gap-6 p-8">
      <LoadingRegion label="Carregando a demanda…" className="flex flex-col gap-6">
        <Skeleton className="h-5 w-64" />
        <Skeleton className="h-16 w-full" />
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="flex flex-col gap-4">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
          <div className="flex flex-col gap-4">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        </div>
      </LoadingRegion>
    </main>
  );
}
