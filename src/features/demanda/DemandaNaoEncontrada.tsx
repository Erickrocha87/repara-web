import Link from "next/link";

import { EmptyState } from "@/ui/States";

/** Body of `not-found.tsx` of the demanda segment (spec AC-17): invalid, unknown or hidden id. */
export function DemandaNaoEncontrada() {
  return (
    <main className="flex flex-col gap-6 p-8">
      <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">Demanda não encontrada</h1>
      <EmptyState
        title="Esta demanda não existe ou não está disponível."
        action={
          <Link href="/demandas" className="text-[14.5px] font-bold text-brand underline">
            Voltar à fila de demandas
          </Link>
        }
      />
    </main>
  );
}
