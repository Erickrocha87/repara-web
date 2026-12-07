import type { CandidataRevisao } from "@/server/painel/dominio";
import { cn } from "@/ui/cn";

/**
 * Similarity signals of one candidate (spec AC-26): Localização, Imagem, Descrição and
 * Semelhança combinada, each as `round(score * 100)%` with a bar AND the text (the bar is decorative, so
 * colour or length is never the only signal). A missing signal says "Sem dado". Nothing is
 * explained in words: the backend does not produce explanations and none is invented.
 */

/** 0..1 as a whole percentage; `undefined` for a missing or non-finite value. Clamped. */
export function percentual(score: number | undefined): number | undefined {
  if (score === undefined || !Number.isFinite(score)) return undefined;
  return Math.round(Math.min(1, Math.max(0, score)) * 100);
}

function Sinal({
  rotulo,
  score,
  detalhe,
}: {
  rotulo: string;
  score: number | undefined;
  detalhe?: string;
}) {
  const valor = percentual(score);
  return (
    <li className="flex flex-col justify-center gap-[9px] px-6 py-[18px] lg:border-l lg:border-line">
      <div className="flex items-baseline justify-between gap-3 text-[15px]">
        <span className="font-bold text-ink">{rotulo}</span>
        <span className="font-bold tabular-nums text-ink">
          {valor === undefined ? <span className="text-[14px] font-bold text-ink-3">Sem dado</span> : `${valor}%`}
        </span>
      </div>
      {/* Decorative: the percentage (or "Sem dado") beside it is the signal. */}
      <div
        aria-hidden="true"
        className={cn(
          "block h-2 overflow-hidden rounded-pill",
          valor === undefined ? "bg-white shadow-[inset_0_0_0_1px_var(--color-line-2)]" : "bg-soft",
        )}
      >
        {valor === undefined ? null : <div className="h-full rounded-pill bg-brand" style={{ width: `${valor}%` }} />}
      </div>
      <p className="min-h-[1.45em] text-[14px] leading-[1.45] text-ink-3">{detalhe}</p>
    </li>
  );
}

/** The combined score: the first cell of the panel, 40 px (it comes last in the list, first on screen). */
function Combinado({ score }: { score: number }) {
  const valor = percentual(score);
  return (
    <li className="order-first flex flex-col justify-center gap-1 px-6 py-[18px]">
      <span className="text-[14px] leading-[1.45] font-bold text-ink-2">Semelhança combinada</span>
      <span className="text-[40px] leading-none font-extrabold tracking-[-0.02em] tabular-nums text-ink">
        {valor === undefined ? <span className="text-[14px] font-bold text-ink-3">Sem dado</span> : `${valor}%`}
      </span>
    </li>
  );
}

/** "A N m, dentro do raio de R m" (or "fora do raio"). */
export function textoDeLocalizacao(distanciaMetros: number, raioMetros: number): string {
  const distancia = Math.round(distanciaMetros);
  const raio = Math.round(raioMetros);
  return `A ${distancia} m, ${distanciaMetros <= raioMetros ? "dentro" : "fora"} do raio de ${raio} m`;
}

export function SinaisSemelhanca({ candidata }: { candidata: CandidataRevisao }) {
  return (
    <ul
      aria-label="Sinais de semelhança"
      className="grid grid-cols-2 lg:grid-cols-[minmax(0,1.3fr)_repeat(3,minmax(0,1fr))]"
    >
      <Sinal
        rotulo="Localização"
        score={candidata.scoreLocalizacao}
        detalhe={textoDeLocalizacao(candidata.distanciaMetros, candidata.raioMetros)}
      />
      <Sinal rotulo="Imagem" score={candidata.scoreImagem} />
      <Sinal rotulo="Descrição" score={candidata.scoreDescricao} />
      <Combinado score={candidata.scoreFinal} />
    </ul>
  );
}
