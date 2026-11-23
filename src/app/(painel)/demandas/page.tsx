import { Suspense } from "react";

import { CarregandoFila } from "@/features/demandas/CarregandoFila";
import { FilaDemandas } from "@/features/demandas/FilaDemandas";
import type { ParametrosBrutos } from "@/features/demandas/parametros";

// `searchParams` and the session cookie are request-time data, so both are read
// inside `FilaDemandas`, behind Suspense (`cacheComponents`). The page only hands
// over the promise.
export default function PaginaFilaDemandas({
  searchParams,
}: {
  searchParams: Promise<ParametrosBrutos>;
}) {
  return (
    <Suspense fallback={<CarregandoFila />}>
      <FilaDemandas searchParams={searchParams} />
    </Suspense>
  );
}
