import { MAX_RODADA } from "@/server/painel/dominio";

import { lerIdDemanda } from "../demanda/parametros";
import type { CampoRevisao } from "./estado";

/**
 * Input of the review decision (spec AC-27, ADR-W4: own code, no schema library). Nothing from
 * the browser is trusted: unknown fields are ignored, ids must be plain positive integers,
 * `rodada` a canonical integer from 1 to `MAX_RODADA`, values must be strings (a `File` is
 * invalid) and the decision is one of three exact words. The candidate field is read only to
 * associate; otherwise it is ignored. Whether the candidate was offered, is open and the
 * occurrence is still waiting in the same round are checked by the action against the
 * repository.
 */

export type PedidoRevisao =
  | { decisao: "ASSOCIAR"; ocorrenciaId: number; demandaId: number; rodada: number }
  | { decisao: "NOVA_DEMANDA"; ocorrenciaId: number; rodada: number }
  | { decisao: "REPROCESSAR"; ocorrenciaId: number; rodada: number };

export type LeituraRevisao =
  | { ok: true; pedido: PedidoRevisao }
  /** `campos`: form fields to flag; empty when the problem is not something the user can fix. */
  | { ok: false; campos: readonly CampoRevisao[] };

/** Digits of `MAX_RODADA`: the raw text is bounded before it is parsed. */
const MAX_DIGITOS_RODADA = String(MAX_RODADA).length;
const INTEIRO_CANONICO = /^[1-9][0-9]*$/;

function id(valor: FormDataEntryValue | null): number | undefined {
  return typeof valor === "string" ? lerIdDemanda(valor) : undefined;
}

function lerRodada(valor: FormDataEntryValue | null): number | undefined {
  if (typeof valor !== "string" || valor.length > MAX_DIGITOS_RODADA) return undefined;
  if (!INTEIRO_CANONICO.test(valor)) return undefined;
  const rodada = Number(valor);
  return rodada <= MAX_RODADA ? rodada : undefined;
}

export function lerPedidoRevisao(formData: FormData): LeituraRevisao {
  const decisao = formData.get("decisao");
  const ocorrenciaId = id(formData.get("ocorrenciaId"));
  const rodada = lerRodada(formData.get("rodada"));
  if (ocorrenciaId === undefined || rodada === undefined) return { ok: false, campos: [] };
  if (decisao === "NOVA_DEMANDA" || decisao === "REPROCESSAR") {
    return { ok: true, pedido: { decisao, ocorrenciaId, rodada } };
  }
  if (decisao === "ASSOCIAR") {
    const demandaId = id(formData.get("demandaId"));
    if (demandaId === undefined) return { ok: false, campos: ["demandaId"] };
    return { ok: true, pedido: { decisao, ocorrenciaId, demandaId, rodada } };
  }
  return { ok: false, campos: [] };
}
