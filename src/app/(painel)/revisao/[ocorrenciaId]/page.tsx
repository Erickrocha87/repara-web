import { Suspense } from "react";

import { CarregandoRevisao } from "@/features/revisao/CarregandoRevisao";
import { DetalheRevisao } from "@/features/revisao/DetalheRevisao";

// `params` and the session cookie are request-time data, so both are read inside
// `DetalheRevisao`, behind Suspense (`cacheComponents`). The page only hands the promise over.
export default function PaginaRevisaoDaOcorrencia({
  params,
}: {
  params: Promise<{ ocorrenciaId: string }>;
}) {
  return (
    <Suspense fallback={<CarregandoRevisao />}>
      <DetalheRevisao params={params} />
    </Suspense>
  );
}
