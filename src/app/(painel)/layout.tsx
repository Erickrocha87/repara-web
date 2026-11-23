import { Suspense, type ReactNode } from "react";

import { GuardaDoPainel } from "@/features/shell/GuardaDoPainel";

// Reading the session cookie is request-time work, so it sits behind Suspense
// (`cacheComponents`). Minimal layout for T5; the sidebar and shell come in T7.
export default function PainelLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={null}>
      <GuardaDoPainel>{children}</GuardaDoPainel>
    </Suspense>
  );
}
