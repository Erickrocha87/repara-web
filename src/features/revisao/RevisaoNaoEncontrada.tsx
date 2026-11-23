import Link from "next/link";

import { EmptyState } from "@/ui/States";

/** Body of `not-found.tsx` of the review segment (spec AC-28): an id that is not a valid occurrence id. */
export function RevisaoNaoEncontrada() {
  return (
    <main className="flex flex-col gap-6 p-8">
      <h1 className="text-[28px] font-extrabold tracking-[-0.03em] text-ink">
        Ocorrência não encontrada
      </h1>
      <EmptyState
        title="Esta ocorrência não existe ou não está disponível."
        action={
          <Link href="/revisao" className="text-[14.5px] font-bold text-brand underline">
            Voltar à fila de revisão
          </Link>
        }
      />
    </main>
  );
}
