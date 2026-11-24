import {
  PAPEIS_AUTORIZAVEIS,
  type AutorizarServidor,
  type PapelAutorizavel,
  type Servidor,
} from "@/server/painel/dominio";

import {
  MAX_EMAIL,
  MSG_EMAIL_INVALIDO,
  MSG_EMAIL_VAZIO,
  MSG_PAPEL_INVALIDO,
  type CampoAutorizacao,
} from "./estado";

/**
 * Own validation of the form (ADR-004). The e-mail rule is the backend's `EmailGestor`
 * (backend `API_CONTRACT.md`, "Administration"): at most 160 characters, ASCII only, local part
 * `[A-Za-z0-9._%+-]+`, exactly one `@`, domain `[A-Za-z0-9.-]+`; no whitespace, control
 * character, comma, quote or non-ASCII look-alike. The backend is still the authority.
 */

const EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$/;
const ID_SERVIDOR = /^[1-9][0-9]{0,15}$/;

export function emailValido(email: string): boolean {
  return email.length <= MAX_EMAIL && EMAIL.test(email);
}

/** Message for an e-mail typed in the form, or `undefined` when it is acceptable. */
export function erroDeEmail(email: string): string | undefined {
  if (email === "") return MSG_EMAIL_VAZIO;
  return emailValido(email) ? undefined : MSG_EMAIL_INVALIDO;
}

export function lerPapel(valor: unknown): PapelAutorizavel | undefined {
  return PAPEIS_AUTORIZAVEIS.find((papel) => papel === valor);
}

export type LeituraAutorizacao =
  | { ok: true; pedido: AutorizarServidor }
  | { ok: false; campos: Readonly<Partial<Record<CampoAutorizacao, string>>> };

/**
 * Reads the authorization form. Only the two known fields are looked at; anything else is
 * ignored. The e-mail is trimmed at both ends (a pasted address often carries a space): the
 * trimmed value is what is validated and sent.
 */
export function lerPedidoAutorizacao(dados: FormData): LeituraAutorizacao {
  const bruto = dados.get("email");
  const email = typeof bruto === "string" ? bruto.trim() : "";
  const papel = lerPapel(dados.get("papel"));
  const campos: Partial<Record<CampoAutorizacao, string>> = {};
  const erro = erroDeEmail(email);
  if (erro !== undefined) campos.email = erro;
  if (papel === undefined) campos.papel = MSG_PAPEL_INVALIDO;
  if (campos.email !== undefined || campos.papel !== undefined || papel === undefined) {
    return { ok: false, campos };
  }
  return { ok: true, pedido: { email, papel } };
}

/** A positive integer id as plain digits, or `undefined` (no sign, no leading zero, no exponent). */
export function lerIdServidor(valor: unknown): number | undefined {
  if (typeof valor !== "string" || !ID_SERVIDOR.test(valor)) return undefined;
  const id = Number(valor);
  return Number.isSafeInteger(id) ? id : undefined;
}

/**
 * Whether `servidor` is the signed-in manager's own row. The backend does not say which row is
 * the caller's (`GET /gestor/me` has no id or e-mail), so the only link is the name, and only
 * when it is unique in the list. This is a UX guard: an ambiguous name is not blocked here and
 * the backend answers `409` for the caller's own row.
 */
export function ehLinhaDoGestor(
  lista: readonly Servidor[],
  servidor: Servidor,
  nomeDoGestor: string,
): boolean {
  if (servidor.nome !== nomeDoGestor) return false;
  return lista.filter((s) => s.nome === nomeDoGestor).length === 1;
}

/** True when `servidor` is the only active administrator (the backend refuses to deactivate it). */
export function ehUltimoAdministrador(lista: readonly Servidor[], servidor: Servidor): boolean {
  if (!servidor.ativo || servidor.papel !== "ADMINISTRADOR") return false;
  return lista.filter((s) => s.ativo && s.papel === "ADMINISTRADOR").length <= 1;
}
