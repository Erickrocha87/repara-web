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
    <nav aria-label="Situação das demandas" className="flex gap-1 rounded-12 bg-[#E9EDEB] p-1">
      {ABAS.map((aba) => {
        const atual = aba.id === parametros.aba;
        return (
          <Link
            key={aba.id}
            href={hrefDaFila(parametros, { aba: aba.id, situacao: undefined, pagina: 1 })}
            aria-current={atual ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-2 rounded-9 px-3.5 text-[14px] font-semibold",
              atual
                ? "bg-white text-ink shadow-[0_1px_2px_rgba(22,32,29,0.12)]"
                : "text-ink-2 hover:text-ink",
            )}
          >
            {aba.rotulo}
            <span className="text-[13px] text-ink-3 tabular-nums">{totais[aba.id]}</span>
          </Link>
        );
      })}
    </nav>
  );
}
