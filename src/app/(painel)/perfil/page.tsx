import { Suspense } from "react";

import { CarregandoPerfil, PaginaPerfil } from "@/features/perfil/PaginaPerfil";

// Any signed-in manager edits their own profile. The session is request-time data, checked inside
// `PaginaPerfil`, behind Suspense (`cacheComponents`).
export default function PaginaMeuPerfil() {
  return (
    <Suspense fallback={<CarregandoPerfil />}>
      <PaginaPerfil />
    </Suspense>
  );
}
