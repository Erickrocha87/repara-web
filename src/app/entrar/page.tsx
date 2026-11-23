import { Suspense } from "react";

import { TelaEntrar, type ParametrosDeEntrar } from "@/features/entrar/TelaEntrar";

// Reading the session cookie is request-time work, so it sits behind Suspense
// (`cacheComponents`). `searchParams` is a Promise in Next 16.
export default function EntrarPage({
  searchParams,
}: {
  searchParams: Promise<ParametrosDeEntrar>;
}) {
  return (
    <Suspense fallback={null}>
      <TelaEntrar searchParams={searchParams} />
    </Suspense>
  );
}
