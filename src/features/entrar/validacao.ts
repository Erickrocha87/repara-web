import {
  MSG_EMAIL_INVALIDO,
  MSG_SENHA_LONGA,
  MSG_SENHA_VAZIA,
  estadoDeValidacao,
  type EstadoEntrar,
} from "./estado";

/** Backend limits of `POST /gestor/sessao/senha` (API contract): e-mail 3..160 with "@", password 1..128. */
const EMAIL_MIN = 3;
const EMAIL_MAX = 160;
const SENHA_MAX = 128;

export type Credenciais = { email: string; senha: string };

/**
 * Validates the password form before any request. The e-mail is trimmed (a pasted trailing
 * space must not count as a wrong e-mail); the password is sent exactly as typed. Messages
 * are app-owned and never echo a value.
 */
export function lerCredenciais(
  email: FormDataEntryValue | null,
  senha: FormDataEntryValue | null,
): { ok: true; valor: Credenciais } | { ok: false; estado: EstadoEntrar } {
  const emailLimpo = typeof email === "string" ? email.trim() : "";
  if (emailLimpo.length < EMAIL_MIN || emailLimpo.length > EMAIL_MAX || !emailLimpo.includes("@")) {
    return { ok: false, estado: estadoDeValidacao("email", MSG_EMAIL_INVALIDO) };
  }
  if (typeof senha !== "string" || senha === "") {
    return { ok: false, estado: estadoDeValidacao("senha", MSG_SENHA_VAZIA) };
  }
  if (senha.length > SENHA_MAX) {
    return { ok: false, estado: estadoDeValidacao("senha", MSG_SENHA_LONGA) };
  }
  return { ok: true, valor: { email: emailLimpo, senha } };
}
