import type { AlterarSituacao, StatusDemanda } from "@/server/painel/dominio";

import { lerIdDemanda } from "../parametros";
import { MAX_PROTOCOLO, type CampoSituacao } from "./estado";

/**
 * Input of "Alterar situação" read from a `FormData` (spec AC-21, ADR-W4: own code, no
 * schema library). Nothing from the browser is trusted: unknown fields are ignored, the
 * protocol is only taken when the new status is `EM_ANDAMENTO`, and a value that is not a
 * string (a `File`, say) is invalid. The transition itself is checked against the
 * repository's `transicoesPermitidas` by the action, not here.
 */

const STATUS_CONHECIDOS: readonly StatusDemanda[] = [
  "ABERTA",
  "EM_ANDAMENTO",
  "RESOLVIDA",
  "REJEITADA",
];

/** The concurrency token is opaque to the app; only its size is bounded. */
const MAX_VERSAO = 256;

/** Control and invisible format characters (line breaks, zero-width) have no place in a protocol. */
const CARACTERE_INVISIVEL = /[\p{Cc}\p{Cf}]/u;

export type LeituraSituacao =
  | { ok: true; pedido: AlterarSituacao }
  /**
   * `campos`: form fields to flag. Empty when the problem is not a field the user can fix
   * (a forged or missing id or version).
   */
  | { ok: false; campos: readonly CampoSituacao[] };

function texto(valor: FormDataEntryValue | null): string | undefined {
  return typeof valor === "string" ? valor : undefined;
}

export function lerPedidoSituacao(formData: FormData): LeituraSituacao {
  const bruto = texto(formData.get("demandaId"));
  const demandaId = bruto === undefined ? undefined : lerIdDemanda(bruto);
  const versao = texto(formData.get("versao"));
  if (
    demandaId === undefined ||
    versao === undefined ||
    versao === "" ||
    versao.length > MAX_VERSAO
  ) {
    return { ok: false, campos: [] };
  }

  const statusBruto = texto(formData.get("status"));
  const status = STATUS_CONHECIDOS.find((candidato) => candidato === statusBruto);
  if (status === undefined) return { ok: false, campos: ["status"] };

  if (status !== "EM_ANDAMENTO") {
    // A protocol sent with any other status is dropped, never forwarded.
    return { ok: true, pedido: { demandaId, status, versao } };
  }

  const protocolo = texto(formData.get("numeroProtocolo"))?.trim() ?? "";
  if (!protocoloValido(protocolo)) return { ok: false, campos: ["numeroProtocolo"] };
  return { ok: true, pedido: { demandaId, status, numeroProtocolo: protocolo, versao } };
}

/** Whether the typed protocol is acceptable (the form uses it to enable "Salvar situação"). */
export function protocoloValido(valor: string): boolean {
  const protocolo = valor.trim();
  return (
    protocolo !== "" &&
    Array.from(protocolo).length <= MAX_PROTOCOLO &&
    !CARACTERE_INVISIVEL.test(protocolo)
  );
}
