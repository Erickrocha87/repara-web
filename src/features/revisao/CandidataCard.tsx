import Link from "next/link";

import { FotoGrade } from "@/features/demanda/FotoGrade";
import { rotuloDias } from "@/lib/format/dias";
import type { CandidataRevisao } from "@/server/painel/dominio";
import { CategoriaIcon } from "@/ui/CategoriaBadge";
import { StatusPill } from "@/ui/StatusPill";

import { SinaisSemelhanca } from "./SinaisSemelhanca";

/** Photos shown per candidate; the rest is only counted (spec AC-26). */
export const MAX_FOTOS_CANDIDATA = 2;

/**
 * One candidate demanda of the review (spec AC-26): id (a link to its detail), category,
 * address, status, up to two photos with "Mais N fotos", reports, days open, official protocol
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
  const restantes = candidata.imagens.length - fotos.length;
  return (
    <article
      aria-label={`Candidata: demanda ${demanda.id}`}
      className="flex flex-col gap-4 rounded-14 border border-line bg-white p-5"
    >
      <header className="flex flex-wrap items-center gap-3">
        <CategoriaIcon codigo={demanda.categoria.codigo} size={36} />
        <div className="flex flex-col">
          <h3 className="text-[16px] font-bold text-ink">
            <Link
              href={`/demandas/${demanda.id}`}
              prefetch={false}
              className="text-brand underline"
            >
              Demanda {demanda.id}
            </Link>{" "}
            · {demanda.categoria.nome}
          </h3>
          <p className="text-[14px] text-ink-2">
            {demanda.endereco ? demanda.endereco : "Endereço indisponível"}
          </p>
        </div>
        <StatusPill status={demanda.status} className="ml-auto" />
      </header>

      {fotos.length > 0 ? (
        <div className="flex flex-wrap items-center gap-3">
          <FotoGrade fotos={fotos} data={`demanda ${demanda.id}`} />
          {restantes > 0 ? (
            <p className="text-[13.5px] text-ink-3">
              Mais {restantes} {restantes === 1 ? "foto" : "fotos"}
            </p>
          ) : null}
        </div>
      ) : null}

      <ul className="flex flex-wrap gap-x-6 gap-y-1 text-[14px] text-ink-2">
        <li>
          <span className="font-bold text-ink">{demanda.relatos}</span>{" "}
          {demanda.relatos === 1 ? "relato" : "relatos"}
        </li>
        <li>{dias === undefined ? "Data de abertura indisponível" : `Em aberto: ${rotuloDias(dias)}`}</li>
        <li>
          Protocolo oficial:{" "}
          {demanda.numeroProtocolo ? (
            <span className="font-bold text-ink">{demanda.numeroProtocolo}</span>
          ) : (
            <span className="text-ink-3">Não informado</span>
          )}
        </li>
      </ul>

      <SinaisSemelhanca candidata={candidata} />
    </article>
  );
}
