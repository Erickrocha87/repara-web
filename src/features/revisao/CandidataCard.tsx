import Link from "next/link";

import { FotoGrade } from "@/features/demanda/FotoGrade";
import { rotuloDias } from "@/lib/format/dias";
import type { CandidataRevisao } from "@/server/painel/dominio";
import { CategoriaIcon } from "@/ui/CategoriaBadge";
import { StatusPill } from "@/ui/StatusPill";


/** Photos shown per candidate (spec AC-26). */
export const MAX_FOTOS_CANDIDATA = 2;

/**
 * One candidate demanda of the review (spec AC-26): id (a link to its detail), category,
 * address, status, up to two photos with "Mais fotos" when there are others (no number: the
 * detail carries only a few of them), reports, days open, official protocol
 * and the similarity signals. Shows no citizen data. `dias` is computed on the server (the
 * clock is read there); `undefined` when the creation date is invalid.
 */
export function CandidataCard({
  candidata,
  dias,
}: {
  candidata: CandidataRevisao;
  dias: number | undefined;
}) {
  const { demanda } = candidata;
  const fotos = candidata.imagens.slice(0, MAX_FOTOS_CANDIDATA);
  const haMaisFotos = candidata.imagens.length > fotos.length;
  return (
    <article
      aria-label={`Candidata: demanda ${demanda.id}`}
      className="flex flex-col gap-3.5 rounded-14 bg-white p-5 shadow-[inset_0_0_0_1px_var(--color-line)]"
    >
      <header className="flex items-center justify-between gap-3">
        <h3 className="text-[16px] font-bold tracking-[-0.01em] text-ink">Demanda candidata</h3>
        <Link
          href={`/demandas/${demanda.id}`}
          prefetch={false}
          className="text-[13.5px] text-ink-3 underline tabular-nums hover:text-ink"
        >
          Demanda {demanda.id}
        </Link>
      </header>

      <div className="flex items-center gap-2.5">
        <CategoriaIcon codigo={demanda.categoria.codigo} size={34} />
        <div className="flex flex-1 flex-col">
          <span className="font-bold text-ink">{demanda.categoria.nome}</span>
          <span className="text-[13.5px] text-ink-3">
            {demanda.endereco ? demanda.endereco : "Endereço indisponível"}
          </span>
        </div>
        <StatusPill status={demanda.status} />
      </div>

      {fotos.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <FotoGrade fotos={fotos} data={`demanda ${demanda.id}`} variante="grade" />
          {haMaisFotos ? <p className="text-[13.5px] text-ink-3">Mais fotos</p> : null}
        </div>
      ) : null}

      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13.5px] text-ink-2">
        <li>
          <span className="font-bold text-ink">{demanda.relatos}</span>{" "}
          {demanda.relatos === 1 ? "relato" : "relatos"}
        </li>
        <li>{dias === undefined ? "Data de abertura indisponível" : `Em aberto: ${rotuloDias(dias)}`}</li>
        <li>
          Protocolo oficial:{" "}
          {demanda.numeroProtocolo ? (
            <span className="font-semibold tabular-nums text-ink">{demanda.numeroProtocolo}</span>
          ) : (
            <span className="text-ink-3">Não informado</span>
          )}
        </li>
      </ul>
    </article>
  );
}
