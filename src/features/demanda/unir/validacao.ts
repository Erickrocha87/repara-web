import { contemCodigoRastreio } from "@/lib/format/codigo";
import type { UnirDemandas } from "@/server/painel/dominio";

import { lerIdDemanda } from "../parametros";
import { MAX_BUSCA, type CampoUniao } from "./estado";

/**
 * Input of "Unir demandas" (spec AC-22, ADR-W4: own code, no schema library). Nothing from the
 * browser is trusted: unknown fields are ignored, ids must be plain positive integers, the
 * values must be strings (a `File` is invalid) and a demanda cannot be merged into itself.
 * Same category, open state and the version are checked by the action against the repository.
 */

/** The concurrency token is opaque to the app; only its size is bounded. */
const MAX_VERSAO = 256;

/** Control and invisible format characters have no place in a search text. */
const CARACTERE_INVISIVEL = /[\p{Cc}\p{Cf}]/u;

export type LeituraUniao =
  | {
      ok: true;
      pedido: UnirDemandas;
      /** Trimmed search text of the list shown to the user ("" = no filter). */
      busca: string;
    }
  /**
   * `campos`: form fields to flag. Empty when the problem is not something the user can fix
   * (a forged or missing demanda id or version).
   */
  | { ok: false; campos: readonly CampoUniao[] };

function texto(valor: FormDataEntryValue | null): string | undefined {
  return typeof valor === "string" ? valor : undefined;
}

export function lerPedidoUniao(formData: FormData): LeituraUniao {
  const brutoAtual = texto(formData.get("demandaId"));
  const demandaId = brutoAtual === undefined ? undefined : lerIdDemanda(brutoAtual);
  const versao = texto(formData.get("versao"));
  if (
    demandaId === undefined ||
    versao === undefined ||
    versao === "" ||
    versao.length > MAX_VERSAO
  ) {
    return { ok: false, campos: [] };
  }

  const brutoOrigem = texto(formData.get("origemId"));
  const origemId = brutoOrigem === undefined ? undefined : lerIdDemanda(brutoOrigem);
  if (origemId === undefined || origemId === demandaId) return { ok: false, campos: ["origemId"] };

  // The search text of the list the user chose from; the action asks the repository for the
  // candidates of that same search to confirm the choice was offered. Absent means no filter.
  const brutaBusca = formData.get("busca");
  const busca = brutaBusca === null ? "" : lerBusca(brutaBusca);
  if (busca === undefined) return { ok: false, campos: ["origemId"] };

  return { ok: true, pedido: { demandaId, origemId, versao }, busca };
}

/**
 * The trimmed search text, or `undefined` when it is not acceptable. Empty is valid (no filter).
 * A text carrying a tracking code is refused: it never goes to the backend (A-15).
 */
export function lerBusca(bruto: unknown): string | undefined {
  if (typeof bruto !== "string") return undefined;
  const busca = bruto.trim();
  if (Array.from(busca).length > MAX_BUSCA || CARACTERE_INVISIVEL.test(busca)) return undefined;
  if (contemCodigoRastreio(busca)) return undefined;
  return busca;
}
