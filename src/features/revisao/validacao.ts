import { lerIdDemanda } from "../demanda/parametros";
import type { CampoRevisao } from "./estado";

/**
 * Input of the review decision (spec AC-27, ADR-W4: own code, no schema library). Nothing from
 * the browser is trusted: unknown fields are ignored, ids must be plain positive integers,
 * values must be strings (a `File` is invalid) and the decision is one of two exact words. For
 * "não associar" the candidate field is ignored. Whether the candidate was offered, is open and
 * the occurrence is still waiting are checked by the action against the repository.
 */

export type PedidoRevisao =
  | { decisao: "ASSOCIAR"; ocorrenciaId: number; demandaId: number }
  | { decisao: "NAO_ASSOCIAR"; ocorrenciaId: number };

export type LeituraRevisao =
  | { ok: true; pedido: PedidoRevisao }
  /** `campos`: form fields to flag; empty when the problem is not something the user can fix. */
  | { ok: false; campos: readonly CampoRevisao[] };

function id(valor: FormDataEntryValue | null): number | undefined {
  return typeof valor === "string" ? lerIdDemanda(valor) : undefined;
}

export function lerPedidoRevisao(formData: FormData): LeituraRevisao {
  const decisao = formData.get("decisao");
  const ocorrenciaId = id(formData.get("ocorrenciaId"));
  if (ocorrenciaId === undefined) return { ok: false, campos: [] };
  if (decisao === "NAO_ASSOCIAR") return { ok: true, pedido: { decisao, ocorrenciaId } };
  if (decisao === "ASSOCIAR") {
    const demandaId = id(formData.get("demandaId"));
    if (demandaId === undefined) return { ok: false, campos: ["demandaId"] };
    return { ok: true, pedido: { decisao, ocorrenciaId, demandaId } };
  }
  return { ok: false, campos: [] };
}
