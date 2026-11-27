import { STATUS_ABERTOS, type StatusDemanda } from "@/server/painel/dominio";

import { lerIdDemanda } from "../parametros";
import { MAX_MOTIVO, MAX_PROTOCOLO, type CampoSituacao } from "./estado";

/**
 * Input of "Alterar situação" read from a `FormData` (spec AC-21, WD3, ADR-W4: own code, no
 * schema library). Nothing from the browser is trusted: unknown fields are ignored and a
 * value that is not a string (a `File`, say) is invalid. This module only reads and checks
 * the format. Whether the protocol and the reason are required, allowed or dropped, and
 * whether the transition exists, is decided by the action on the fresh read.
 *
 * The text rules mirror the backend's (panel API contract, "Status rules"; backend
 * contract, "change the status" and "Canonical protocol form"). Pure functions, shared by
 * the form and the action.
 */

const STATUS_CONHECIDOS: readonly StatusDemanda[] = [
  "ABERTA",
  "EM_ANDAMENTO",
  "RESOLVIDA",
  "REJEITADA",
];

/** The concurrency token is opaque to the app; only its size is bounded. */
const MAX_VERSAO = 256;

/**
 * Bounds of the raw text, in UTF-16 units, applied before any trim or normalization. Far above
 * what a valid value needs, and small enough that the request body stays under the backend's
 * 4096-byte cap even though the protocol is sent as typed (at most 3 bytes per unit).
 */
const MAX_BRUTO_PROTOCOLO = 300;
const MAX_BRUTO_MOTIVO = 4000;

/** Control, format, line/paragraph separator, private-use, unassigned and lone surrogate. */
const CARACTERE_RECUSADO = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cn}\p{Cs}]/u;
/** More than 3 combining marks in a row. */
const MARCAS_EM_EXCESSO = /\p{M}{4,}/u;
/** Invisible or blank fillers, refused in a protocol only. */
const PREENCHIMENTO_INVISIVEL =
  /\u034F|[\u115F\u1160\u17B4\u17B5\u2800\u3164\uFFA0\u{16FE4}\u{1D159}\u{E0000}-\u{E0FFF}]|[\u180B-\u180F]|[\uFE00-\uFE0F]/u;

/** A free-text field as submitted. `valor` of a valid one is what may be sent. */
export type TextoLido =
  | { tipo: "vazio" }
  | { tipo: "invalido" }
  | { tipo: "valido"; valor: string };

export type PedidoSituacao = {
  demandaId: number;
  status: StatusDemanda;
  versao: string;
  /** Valid value: the typed text, trimmed (the backend stores its canonical form). */
  protocolo: TextoLido;
  /** Valid value: NFC and trimmed. */
  motivo: TextoLido;
};

export type LeituraSituacao =
  | { ok: true; pedido: PedidoSituacao }
  /**
   * `campos`: form fields to flag. Empty when the problem is not a field the user can fix
   * (a forged or missing id or version).
   */
  | { ok: false; campos: readonly CampoSituacao[] };

function texto(valor: FormDataEntryValue | null): string | undefined {
  return typeof valor === "string" ? valor : undefined;
}

function textoAceito(valor: string, maximo: number): boolean {
  const pontos = Array.from(valor).length;
  return (
    pontos >= 1 &&
    pontos <= maximo &&
    !CARACTERE_RECUSADO.test(valor) &&
    !MARCAS_EM_EXCESSO.test(valor)
  );
}

/** The reason as it is checked and sent: NFC, trimmed. */
export function normalizarMotivo(valor: string): string {
  return valor.normalize("NFC").trim();
}

/** The canonical form the backend stores: NFKC, every space as one ordinary space, trimmed. */
export function formaCanonicaProtocolo(valor: string): string {
  return valor
    .normalize("NFKC")
    .replace(/\p{Zs}+/gu, " ")
    .trim();
}

/** Whether the typed reason is acceptable: 1 to 500 code points, one line. */
export function motivoValido(valor: string): boolean {
  if (valor.length > MAX_BRUTO_MOTIVO) return false;
  return textoAceito(normalizarMotivo(valor), MAX_MOTIVO);
}

/** Whether the typed protocol is acceptable: 1 to 50 code points in canonical form. */
export function protocoloValido(valor: string): boolean {
  if (valor.length > MAX_BRUTO_PROTOCOLO) return false;
  const canonico = formaCanonicaProtocolo(valor);
  return textoAceito(canonico, MAX_PROTOCOLO) && !PREENCHIMENTO_INVISIVEL.test(canonico);
}

/** Leaving a closed status for an open one. */
export function reabre(encerrada: boolean, destino: StatusDemanda): boolean {
  return encerrada && STATUS_ABERTOS.includes(destino);
}

function lerTextoLivre(
  entrada: FormDataEntryValue | null,
  maximoBruto: number,
  valido: (valor: string) => boolean,
  paraEnvio: (valor: string) => string,
): TextoLido {
  if (entrada === null) return { tipo: "vazio" };
  const bruto = texto(entrada);
  if (bruto === undefined || bruto.length > maximoBruto) return { tipo: "invalido" };
  if (bruto.trim() === "") return { tipo: "vazio" };
  return valido(bruto) ? { tipo: "valido", valor: paraEnvio(bruto) } : { tipo: "invalido" };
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

  return {
    ok: true,
    pedido: {
      demandaId,
      status,
      versao,
      protocolo: lerTextoLivre(
        formData.get("numeroProtocolo"),
        MAX_BRUTO_PROTOCOLO,
        protocoloValido,
        (v) => v.trim(),
      ),
      motivo: lerTextoLivre(
        formData.get("motivo"),
        MAX_BRUTO_MOTIVO,
        motivoValido,
        normalizarMotivo,
      ),
    },
  };
}
