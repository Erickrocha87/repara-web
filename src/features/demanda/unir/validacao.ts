import { limparTextoDeBusca } from "@/lib/format/busca";
import { contemCodigoRastreio } from "@/lib/format/codigo";
import type { UnirDemandas } from "@/server/painel/dominio";

import { lerIdDemanda } from "../parametros";
import { MAX_BUSCA, type CampoUniao } from "./estado";

/**
 * Input of "Unir demandas" (spec AC-22, ADR-W4: own code, no schema library). Nothing from the
 * browser is trusted: unknown fields are ignored, ids must be plain positive integers, the
 * values must be strings (a `File` is invalid), a demanda cannot be merged into itself and the
 * confirmation must be exactly "sim".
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
      /** Cleaned search text of the list shown to the user ("" = no filter). */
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

function lerTokenVersao(valor: FormDataEntryValue | null): string | undefined {
  const versao = texto(valor);
  return versao === undefined || versao === "" || versao.length > MAX_VERSAO ? undefined : versao;
}

export function lerPedidoUniao(formData: FormData): LeituraUniao {
  const brutoAtual = texto(formData.get("demandaId"));
  const demandaId = brutoAtual === undefined ? undefined : lerIdDemanda(brutoAtual);
  const versao = lerTokenVersao(formData.get("versao"));
  if (demandaId === undefined || versao === undefined) return { ok: false, campos: [] };

  const brutoOrigem = texto(formData.get("origemId"));
  const origemId = brutoOrigem === undefined ? undefined : lerIdDemanda(brutoOrigem);
  const versaoOrigem = lerTokenVersao(formData.get("versaoOrigem"));
  if (origemId === undefined || origemId === demandaId || versaoOrigem === undefined) {
    return { ok: false, campos: ["origemId"] };
  }

  // The search text of the list the user chose from; the action asks the repository for the
  // candidates of that same search to confirm the choice was offered. Absent means no filter.
  const brutaBusca = formData.get("busca");
  const busca = brutaBusca === null ? "" : lerBusca(brutaBusca);
  if (busca === undefined) return { ok: false, campos: ["origemId"] };

  // The union cannot be undone: the box must be checked (client obligation 8, WD6 W-3).
  if (formData.get("confirmacao") !== "sim") return { ok: false, campos: ["confirmacao"] };

  return { ok: true, pedido: { demandaId, origemId, versao, versaoOrigem }, busca };
}

/**
 * The search text to send, or `undefined` when it is not acceptable. Empty is valid (no
 * filter). A text carrying a tracking code is refused: it never goes to the backend (A-15).
 * What the backend's `q` rule refuses beyond that is dropped (`limparTextoDeBusca`).
 */
export function lerBusca(bruto: unknown): string | undefined {
  if (typeof bruto !== "string") return undefined;
  const busca = bruto.trim();
  if (Array.from(busca).length > MAX_BUSCA || CARACTERE_INVISIVEL.test(busca)) return undefined;
  const limpa = limparTextoDeBusca(busca) ?? "";
  // Checked again after cleaning: dropping a character can join the two halves of a code.
  if (contemCodigoRastreio(busca) || contemCodigoRastreio(limpa)) return undefined;
  return limpa;
}
