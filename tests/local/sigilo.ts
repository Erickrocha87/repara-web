import { appendFileSync } from "node:fs";
import path from "node:path";

import { expect } from "vitest";

import type { PainelFailure, Resultado } from "@/server/api/falhas";

import { ambiente } from "./ambiente";

/**
 * Secrecy helpers of the WD8 suite (spec AC-3). Sensitive runtime values (tokens, ID tokens,
 * nonces, `vinculo`, tracking codes, protocols, `motivo`, `descricao`, e-mails, Google subs,
 * staff names) are appended to `<BE0>/sentinelas.txt` for `GerarSegredos.java verificar`, and
 * are only ever compared as booleans, so no value reaches an assertion message or a diff.
 * Failure kinds, statuses, field names and ids are not sensitive and may be printed.
 */

/** Appends each non-empty value as one line of `<BE0>/sentinelas.txt` (append only). */
export function registrarSentinela(...valores: readonly (string | undefined)[]): void {
  const linhas = valores.filter((valor): valor is string => valor !== undefined && valor !== "");
  if (linhas.length === 0) return;
  appendFileSync(
    path.join(ambiente().be0Dir, "sentinelas.txt"),
    linhas.map((linha) => `${linha}\n`).join(""),
    "utf8",
  );
}

/** Boolean assertion: the label is printed, never the compared values. */
export function confirmar(condicao: boolean, rotulo: string): void {
  expect(condicao, rotulo).toBe(true);
}

/** `"ok"` or the failure kind: safe to compare with `toBe` (the diff shows the kind only). */
export function tipoDe(resultado: Resultado<unknown>): "ok" | PainelFailure["tipo"] {
  return resultado.ok ? "ok" : resultado.falha.tipo;
}

/** Failure kind plus its `causa` and fields, e.g. `conflito/protocoloDefinido` or `requisicaoInvalida[categoriaId]`. */
export function descreverFalha(falha: PainelFailure): string {
  let texto: string = falha.tipo;
  if ("causa" in falha && falha.causa !== undefined) texto += `/${falha.causa}`;
  if (falha.tipo === "requisicaoInvalida") texto += `[${falha.campos.join(",")}]`;
  if (falha.tipo === "desconhecida" && falha.status !== undefined) texto += `(${falha.status})`;
  return texto;
}

/** `"ok"` or `descreverFalha`: a value-free outcome to compare or print. */
export function resultadoDe(resultado: Resultado<unknown>): string {
  return resultado.ok ? "ok" : descreverFalha(resultado.falha);
}

/** The value of a success; a failure throws with the step label and the failure kind only. */
export function exigirOk<T>(resultado: Resultado<T>, passo: string): T {
  if (!resultado.ok) {
    throw new Error(`${passo}: ${descreverFalha(resultado.falha)}`);
  }
  return resultado.valor;
}
