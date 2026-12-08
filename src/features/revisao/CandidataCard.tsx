import Link from "next/link";

import { rotuloDias } from "@/lib/format/dias";
import type { CandidataRevisao } from "@/server/painel/dominio";
import { CategoriaIcon } from "@/ui/CategoriaBadge";
import { cn } from "@/ui/cn";
import { Dica } from "@/ui/Dica";
import { Icon } from "@/ui/Icon";
import { StatusPill } from "@/ui/StatusPill";

import { Celula, COLUNA_DA_COMPARACAO, FUNDO_PROBLEMA } from "./Celula";
import { FotosDaRevisao, MaisFotos, RegistroDaCandidata } from "./FotosDaRevisao";
import { textoDeLocalizacao } from "./SinaisSemelhanca";

/** Photos shown per candidate (spec AC-26). */
export const MAX_FOTOS_CANDIDATA = 2;

/** Tooltip of the candidate's description: a demanda has no text of its own. */
export const DICA_DESCRICAO = "Texto do primeiro relato desta demanda";

/**
 * One candidate demanda of the review (spec AC-26), the right column of the side-by-side table:
 * id (a link to its detail), status, category, address, the distance as text ("A N m, dentro do
 * raio de R m"; no drawn map, the review carries no coordinates), up to two photos with "Mais
 * fotos" when there are others (no number: the detail carries only a few of them), reports, days
 * open and the official protocol. Shows no citizen data. `dias` is computed on the server (the
 * clock is read there); `undefined` when the creation date is invalid. The description row shows
 * the demanda's original report (its oldest occurrence), as text only.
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
      className={cn(COLUNA_DA_COMPARACAO, "order-4 lg:col-start-3")}
    >
      <Celula rotulo="" primeira className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <h3 className="text-[17px] font-extrabold tracking-[-0.01em] text-ink">Demanda candidata</h3>
        <Link
          href={`/demandas/${demanda.id}`}
          prefetch={false}
          className="inline-flex items-center gap-1 text-[15px] font-semibold text-brand-ink underline tabular-nums hover:text-brand"
        >
          {/* "#" as in the demanda header; hidden from screen readers ("Demanda 12"). */}
          <span>
            Demanda <span aria-hidden="true">#</span>
            {demanda.id}
          </span>
          <Icon name="ext" size={16} />
        </Link>
        <span className="ml-auto">
          <StatusPill status={demanda.status} />
        </span>
      </Celula>
      <Celula rotulo="Problema" className={cn("flex items-center gap-2.5", FUNDO_PROBLEMA)}>
        <CategoriaIcon codigo={demanda.categoria.codigo} size={30} />
        <b className="text-ink">{demanda.categoria.nome}</b>
      </Celula>
      {/* Same address as the queue (street, then neighbourhood), with the distance to the new
          occurrence under it: one row instead of "Local" plus a "Distância" row. */}
      <Celula rotulo="Local" className="flex flex-col gap-0.5">
        {demanda.endereco ? (
          <>
            <b className="font-semibold text-ink">{demanda.endereco}</b>
            {demanda.bairro ? <span className="text-[14px] text-ink-3">{demanda.bairro}</span> : null}
          </>
        ) : (
          <span className="text-ink-3">Endereço indisponível</span>
        )}
        <span className="text-[14px] font-semibold text-brand-ink">
          {textoDeLocalizacao(candidata.distanciaMetros, candidata.raioMetros)}
        </span>
      </Celula>
      <Celula rotulo="Fotos" className="flex flex-col gap-1.5">
        {fotos.length > 0 ? (
          <FotosDaRevisao
            lado="candidata"
            fotos={fotos}
            todas={candidata.imagens}
            data={`demanda ${demanda.id}`}
            demandaId={demanda.id}
          />
        ) : (
          <RegistroDaCandidata demandaId={demanda.id} fotos={candidata.imagens} />
        )}
        {haMaisFotos ? <MaisFotos primeiraOculta={fotos.length} /> : null}
      </Celula>
      {/* A demanda has no text of its own: the backend sends its original report (oldest occurrence). */}
      <Celula rotulo="Descrição">
        {candidata.descricao?.trim() ? (
          // Where the text comes from goes in a tooltip at its end (owner, 2026-12-07). Right-aligned
          // bubble: this is the rightmost column.
          <p className="break-words whitespace-pre-line text-[16px] leading-[1.55] text-ink">
            {candidata.descricao}
            <Dica texto={DICA_DESCRICAO} alinhamento="fim" className="-my-1 ml-1 align-middle" />
          </p>
        ) : (
          <span className="text-ink-3">Descrição indisponível</span>
        )}
      </Celula>
      <Celula rotulo="Contexto">
        <ul className="flex flex-wrap items-center gap-x-[18px] gap-y-2 text-[14.5px] text-ink-2">
          <li>
            <span className="font-bold text-ink tabular-nums">{demanda.relatos}</span>{" "}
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
      </Celula>
    </article>
  );
}
