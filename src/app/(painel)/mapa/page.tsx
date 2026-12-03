import { Suspense } from "react";

import { CarregandoMapa } from "@/features/mapa/CarregandoMapa";
import { MapaDemandas } from "@/features/mapa/MapaDemandas";

// The session cookie is request-time data, so it is read inside `MapaDemandas`, behind Suspense
// (`cacheComponents`).
export default function PaginaMapa() {
  return (
    <Suspense fallback={<CarregandoMapa />}>
      <MapaDemandas />
    </Suspense>
  );
}
