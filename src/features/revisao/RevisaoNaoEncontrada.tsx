import Link from "next/link";

import { EmptyState } from "@/ui/States";

/** Body of `not-found.tsx` of the review segment (spec AC-28): an id that is not a valid occurrence id. */
export function RevisaoNaoEncontrada() {
  return (
    <main className="flex flex-col gap-6 px-10 pt-7 pb-10">
      <h1 className="text-[30px] leading-[1.15] font-extrabold tracking-[-0.03em] text-ink">
        Ocorrência não encontrada
      </h1>
      <EmptyState
        title="Esta ocorrência não existe ou não está disponível."
        action={
          <Link href="/revisao" className="inline-flex min-h-11 items-center justify-center rounded-10 bg-white px-[18px] text-[15px] font-bold text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] hover:bg-hover hover:shadow-[inset_0_0_0_1px_var(--color-ctl)]">
            Voltar à fila de revisão
          </Link>
        }
      />
    </main>
  );
}
