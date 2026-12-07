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
    <nav aria-label="Situação das demandas" className="flex gap-1 rounded-12 bg-soft p-1">
      {ABAS.map((aba) => {
        const atual = aba.id === parametros.aba;
        return (
          <Link
            key={aba.id}
            href={hrefDaFila(parametros, { aba: aba.id, situacao: undefined, pagina: 1 })}
            aria-current={atual ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-2 rounded-9 px-3.5 text-[14.5px]",
              atual
                ? "bg-white font-bold text-ink shadow-[0_1px_2px_rgba(22,32,29,0.16)]"
                : "font-semibold text-ink-2 hover:text-ink",
            )}
          >
            {aba.rotulo}
            <span className="font-semibold text-ink-3 tabular-nums">{totais[aba.id]}</span>
          </Link>
        );
      })}
    </nav>
  );
}
