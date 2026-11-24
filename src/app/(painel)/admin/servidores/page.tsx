import { Suspense } from "react";

import { CarregandoServidores } from "@/features/servidores/CarregandoServidores";
import { PaginaServidores } from "@/features/servidores/PaginaServidores";

// Administrators only. The session cookie is request-time data, so the session and the role are
// checked inside `PaginaServidores`, behind Suspense (`cacheComponents`).
export default function PaginaAdminServidores() {
  return (
    <Suspense fallback={<CarregandoServidores />}>
      <PaginaServidores />
    </Suspense>
  );
}
