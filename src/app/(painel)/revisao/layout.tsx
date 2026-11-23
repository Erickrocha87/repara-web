import type { ReactNode } from "react";

import { AvisosRevisao } from "@/features/revisao/AvisosRevisao";

// Only keeps the notice of a decision mounted while the screen moves from one item to the next.
// It is not a security boundary: every page of this segment calls the session DAL itself.
export default function LayoutRevisao({ children }: { children: ReactNode }) {
  return <AvisosRevisao>{children}</AvisosRevisao>;
}
