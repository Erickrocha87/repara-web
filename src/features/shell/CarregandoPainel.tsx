import { LoadingRegion, Skeleton } from "@/ui/Skeleton";

/**
 * Loading state of the panel: used by `app/(painel)/loading.tsx` and as the
 * fallback of the layout's Suspense (the session read is request-time work).
 * A `status` region with pt-BR text, so assistive tech announces it once.
 */
export function CarregandoPainel() {
  return (
    <main className="p-8">
      <LoadingRegion label="Carregando o painel…" className="flex flex-col gap-4">
        <Skeleton className="h-[35px] w-72" />
        <Skeleton className="h-5 w-96" />
        <Skeleton className="h-64 w-full" />
      </LoadingRegion>
    </main>
  );
}
