import { LoadingRegion, Skeleton } from "@/ui/Skeleton";

/** Loading state of the review (spec AC-28): a `status` region with skeleton blocks. Fallback of the pages' Suspense. */
export function CarregandoRevisao() {
  return (
    <main className="flex flex-col gap-6 px-10 pt-7 pb-10">
      <LoadingRegion label="Carregando a revisão…" className="flex flex-col gap-5">
        <Skeleton className="h-9 w-80" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-96 w-full" />
      </LoadingRegion>
    </main>
  );
}
