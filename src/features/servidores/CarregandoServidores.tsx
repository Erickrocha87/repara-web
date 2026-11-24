import { LoadingRegion, Skeleton } from "@/ui/Skeleton";

/** Loading state of the staff administration (spec AC-21): a `status` region with skeleton blocks. Fallback of the page's Suspense. */
export function CarregandoServidores() {
  return (
    <main className="flex flex-col gap-6 p-8">
      <LoadingRegion label="Carregando os servidores…" className="flex flex-col gap-6">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </LoadingRegion>
    </main>
  );
}
