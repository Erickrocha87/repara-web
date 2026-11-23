import { Suspense } from "react";

import { CarregandoDemanda } from "@/features/demanda/CarregandoDemanda";
import { DetalheDemanda } from "@/features/demanda/DetalheDemanda";

// `params`, `searchParams` and the session cookie are request-time data, so all three
// are read inside `DetalheDemanda`, behind Suspense (`cacheComponents`). The page only
// hands the promises over.
export default function PaginaDetalheDemanda({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<CarregandoDemanda />}>
      <DetalheDemanda params={params} searchParams={searchParams} />
    </Suspense>
  );
}
