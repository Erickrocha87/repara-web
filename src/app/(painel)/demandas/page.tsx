import { Suspense } from "react";

import { FilaDemandas } from "@/features/demandas/FilaDemandas";
import { CarregandoPainel } from "@/features/shell/CarregandoPainel";

// Reading the session cookie (the DAL check in `FilaDemandas`) is request-time
// work, so it sits behind Suspense (`cacheComponents`).
export default function FilaDemandasPlaceholder() {
  return (
    <Suspense fallback={<CarregandoPainel />}>
      <FilaDemandas />
    </Suspense>
  );
}
