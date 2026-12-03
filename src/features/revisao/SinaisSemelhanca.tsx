import type { CandidataRevisao } from "@/server/painel/dominio";

/**
 * Similarity signals of one candidate (spec AC-26): Localização, Imagem, Descrição and
 * Combinado, each as `round(score * 100)%` with a bar AND the text (the bar is decorative, so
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
  destaque = false,
}: {
  rotulo: string;
  score: number | undefined;
  detalhe?: string;
  destaque?: boolean;
}) {
  const valor = percentual(score);
  return (
    <li className={destaque ? "flex flex-col gap-2 lg:border-l lg:border-line lg:pl-7" : "flex flex-col gap-2"}>
      <div className="flex items-baseline justify-between gap-3 text-[14px]">
        <span className={destaque ? "font-extrabold text-ink" : "font-bold text-ink"}>
          {rotulo}
        </span>
        <span className={destaque ? "font-extrabold tabular-nums text-ink" : "font-bold tabular-nums text-ink"}>
          {valor === undefined ? <span className="font-normal text-ink-3">Sem dado</span> : `${valor}%`}
        </span>
      </div>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-[4px] bg-[#E9EDEB]">
        {valor === undefined ? null : (
          <div
            className={destaque ? "h-full rounded-[4px] bg-situacao-aberta-fg" : "h-full rounded-[4px] bg-ink-2"}
            style={{ width: `${valor}%` }}
          />
        )}
      </div>
      {detalhe === undefined ? null : <p className="text-[13.5px] leading-[1.45] text-ink-3">{detalhe}</p>}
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
    <ul aria-label="Sinais de semelhança" className="grid grid-cols-2 gap-7 lg:grid-cols-4">
      <Sinal
        rotulo="Localização"
        score={candidata.scoreLocalizacao}
        detalhe={textoDeLocalizacao(candidata.distanciaMetros, candidata.raioMetros)}
      />
      <Sinal rotulo="Imagem" score={candidata.scoreImagem} />
      <Sinal rotulo="Descrição" score={candidata.scoreDescricao} />
      <Sinal rotulo="Combinado" score={candidata.scoreFinal} destaque />
    </ul>
  );
}
