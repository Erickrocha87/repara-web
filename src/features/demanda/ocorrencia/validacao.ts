import { lerIdDemanda } from "../parametros";
import type { CampoOcorrencia } from "./estado";

/**
 * Input of "Separar" and "Corrigir categoria" (spec AC-23, AC-24, ADR-W4: own code, no schema
 * library). Nothing from the browser is trusted: unknown fields are ignored, ids must be plain
 * positive integers, values must be strings (a `File` is invalid). Whether the occurrence
 * version and the category list are checked by the action against the repository; whether the
 * occurrence belongs to the demanda is checked by the backend (`409`, spec A-9), not by the app.
 */

/** The concurrency token is opaque to the app; only its size is bounded. */
const MAX_VERSAO = 256;

export type PedidoOcorrencia = {
  demandaId: number;
  ocorrenciaId: number;
  /** The demanda's `versao` the user saw. */
  versao: string;
};

export type LeituraOcorrencia<T> =
  | { ok: true; pedido: T }
  /**
   * `campos`: form fields to flag. Empty when the problem is not something the user can fix
   * (a forged or missing id or version).
   */
  | { ok: false; campos: readonly CampoOcorrencia[] };

function texto(valor: FormDataEntryValue | null): string | undefined {
  return typeof valor === "string" ? valor : undefined;
}

function id(valor: FormDataEntryValue | null): number | undefined {
  const bruto = texto(valor);
  return bruto === undefined ? undefined : lerIdDemanda(bruto);
}

function lerBase(formData: FormData): PedidoOcorrencia | undefined {
  const demandaId = id(formData.get("demandaId"));
  const ocorrenciaId = id(formData.get("ocorrenciaId"));
  const versao = texto(formData.get("versao"));
  if (
    demandaId === undefined ||
    ocorrenciaId === undefined ||
    versao === undefined ||
    versao === "" ||
    versao.length > MAX_VERSAO
  ) {
    return undefined;
  }
  return { demandaId, ocorrenciaId, versao };
}

export function lerPedidoSeparar(formData: FormData): LeituraOcorrencia<PedidoOcorrencia> {
  const base = lerBase(formData);
  return base === undefined ? { ok: false, campos: [] } : { ok: true, pedido: base };
}

export type PedidoCategoria = PedidoOcorrencia & { categoriaId: number };

export function lerPedidoCategoria(formData: FormData): LeituraOcorrencia<PedidoCategoria> {
  const base = lerBase(formData);
  if (base === undefined) return { ok: false, campos: [] };
  const categoriaId = id(formData.get("categoriaId"));
  if (categoriaId === undefined) return { ok: false, campos: ["categoriaId"] };
  return { ok: true, pedido: { ...base, categoriaId } };
}
