import { LoadingRegion, Skeleton } from "@/ui/Skeleton";

/** Loading state of the review (spec AC-28): a `status` region with skeleton blocks. Fallback of the pages' Suspense. */
export function CarregandoRevisao() {
  return (
    <main className="flex flex-col gap-6 p-8">
      <LoadingRegion label="Carregando a revisão…" className="flex flex-col gap-6">
        <Skeleton className="h-9 w-80" />
        <div className="grid gap-6 lg:grid-cols-2">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      </LoadingRegion>
    </main>
  );
}
