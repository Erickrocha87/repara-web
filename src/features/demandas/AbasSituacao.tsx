import Link from "next/link";

import type { Aba } from "@/server/painel/dominio";
import { cn } from "@/ui/cn";

import { hrefDaFila, type ParametrosFila } from "./parametros";

const ABAS: readonly { id: Aba; rotulo: string }[] = [
  { id: "abertas", rotulo: "Não encerradas" },
  { id: "encerradas", rotulo: "Encerradas" },
];

/**
 * Tabs of the queue as links (the state lives in the URL, AC-13). Changing tab
 * drops the situacao filter (it belongs to a tab) and goes back to page 1; the
 * other filters stay. Each tab shows its own total.
 */
export function AbasSituacao({
  parametros,
  totais,
}: {
  parametros: ParametrosFila;
  totais: { abertas: number; encerradas: number };
}) {
  return (
    <nav aria-label="Situação das demandas" className="flex gap-6 border-b border-line">
      {ABAS.map((aba) => {
        const atual = aba.id === parametros.aba;
        return (
          <Link
            key={aba.id}
            href={hrefDaFila(parametros, { aba: aba.id, situacao: undefined, pagina: 1 })}
            aria-current={atual ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-1 py-3 text-[15px] font-bold",
              atual ? "border-brand text-brand-ink" : "border-transparent text-ink-2",
            )}
          >
            {aba.rotulo}
            <span className="ml-2 rounded-pill bg-canvas px-2 py-0.5 text-[13px] tabular-nums">
              {totais[aba.id]}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
