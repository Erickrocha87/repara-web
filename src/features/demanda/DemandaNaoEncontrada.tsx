import Link from "next/link";

import { EmptyState } from "@/ui/States";

/** Body of `not-found.tsx` of the demanda segment (spec AC-17): invalid, unknown or hidden id. */
export function DemandaNaoEncontrada() {
  return (
    <main className="flex flex-col gap-5 px-9 pt-7 pb-8">
      <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.03em] text-ink">Demanda não encontrada</h1>
      <EmptyState
        title="Esta demanda não existe ou não está disponível."
        action={
          <Link
            href="/demandas"
            className="inline-flex min-h-11 items-center justify-center rounded-10 bg-white px-[18px] text-[15px] font-bold text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-hover hover:shadow-[inset_0_0_0_1px_var(--color-ctl)]"
          >
            Voltar à fila de demandas
          </Link>
        }
      />
    </main>
  );
}
