import { Suspense } from "react";

import { CarregandoRevisao } from "@/features/revisao/CarregandoRevisao";
import { DetalheRevisao } from "@/features/revisao/DetalheRevisao";

// The session cookie is request-time data, so it is read inside `DetalheRevisao`, behind Suspense
// (`cacheComponents`). Without an id the first (oldest) item of the queue is shown.
export default function PaginaRevisao() {
  return (
    <Suspense fallback={<CarregandoRevisao />}>
      <DetalheRevisao />
    </Suspense>
  );
}
