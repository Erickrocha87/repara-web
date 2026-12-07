import type { Metadata } from "next";

import { TelaConvite } from "@/features/convite/TelaConvite";

export const metadata: Metadata = {
  title: "Convite · Repara",
  // A link page must never be indexed.
  robots: { index: false, follow: false },
};

/**
 * Public staff link page (spec 2026-12-04-acesso-por-convite, P3). The token is in the URL
 * fragment, which the browser never sends; the client screen reads it. `Referrer-Policy:
 * no-referrer` is global (`next.config.ts`) and the proxy marks it `no-store`.
 */
export default function ConvitePage() {
  return <TelaConvite />;
}
