import { Suspense, type ReactNode } from "react";

import { CarregandoPainel } from "@/features/shell/CarregandoPainel";
import { GuardaDoPainel } from "@/features/shell/GuardaDoPainel";

// Reading the session cookie is request-time work, so it sits behind Suspense
// (`cacheComponents`) with an accessible loading state (`status`), not a blank page.
export default function PainelLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<CarregandoPainel />}>
      <GuardaDoPainel>{children}</GuardaDoPainel>
    </Suspense>
  );
}
