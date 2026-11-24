import "server-only";

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

/**
 * Sealed value of the login cookie (spec AC-18): `{state, verificador, vinculo}`
 * and an expiry, AES-256-GCM from `node:crypto`, key = HKDF-SHA256 of
 * `PAINEL_SESSION_SECRET` with its own `info` and AAD label, so a session cookie
 * never opens as a login cookie and the reverse. Same wire format as the session
 * seal: base64url of `version(1) | iv(12) | tag(16) | ciphertext`.
 *
 * Nothing here logs, and errors never carry the value, the key or the content.
 */

export type ConteudoLogin = {
  /** OAuth `state`, compared in constant time on the way back. */
  state: string;
  /** PKCE code verifier (RFC 7636), 43 to 128 characters. */
  verificador: string;
  /** Secret bound to the backend nonce. */
  vinculo: string;
  /** Epoch seconds. */
  expiraEmSeg: number;
};

export type ResultadoAbrirLogin =
  | { ok: true; conteudo: ConteudoLogin }
  | { ok: false; motivo: "invalido" | "expirado" };

const VERSAO = 1;
const BYTES_IV = 12;
const BYTES_TAG = 16;
const ROTULO = Buffer.from("repara-painel-login:v1", "utf8");
const INFO_HKDF = Buffer.from("repara-painel-login-chave:v1", "utf8");
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const MAX_VALOR_ACEITO = 2048;
const MAX_CAMPO = 256;

function derivarChave(segredo: Uint8Array): Buffer {
  return Buffer.from(hkdfSync("sha256", segredo, Buffer.alloc(0), INFO_HKDF, 32));
}

function aad(): Buffer {
  return Buffer.concat([Buffer.from([VERSAO]), ROTULO]);
}

export function selarLogin(conteudo: ConteudoLogin, segredo: Uint8Array): string {
  const claro = Buffer.from(
    JSON.stringify({
      s: conteudo.state,
      v: conteudo.verificador,
      b: conteudo.vinculo,
      e: conteudo.expiraEmSeg,
    }),
    "utf8",
  );
  const iv = randomBytes(BYTES_IV);
  const cifra = createCipheriv("aes-256-gcm", derivarChave(segredo), iv, {
    authTagLength: BYTES_TAG,
  });
  cifra.setAAD(aad());
  const cifrado = Buffer.concat([cifra.update(claro), cifra.final()]);
  return Buffer.concat([Buffer.from([VERSAO]), iv, cifra.getAuthTag(), cifrado]).toString(
    "base64url",
  );
}

function campo(json: object, nome: string): string | undefined {
  const valor: unknown = Reflect.get(json, nome);
  return typeof valor === "string" && valor !== "" && valor.length <= MAX_CAMPO ? valor : undefined;
}

function lerConteudo(json: unknown): ConteudoLogin | undefined {
  if (typeof json !== "object" || json === null) return undefined;
  const state = campo(json, "s");
  const verificador = campo(json, "v");
  const vinculo = campo(json, "b");
  const e: unknown = Reflect.get(json, "e");
  if (state === undefined || verificador === undefined || vinculo === undefined) return undefined;
  if (typeof e !== "number" || !Number.isSafeInteger(e) || e <= 0) return undefined;
  return { state, verificador, vinculo, expiraEmSeg: e };
}

/** Tampering, another key, garbage or oversize is `invalido`; an authentic value past its expiry is `expirado`. */
export function abrirLogin(
  valor: string | undefined,
  segredo: Uint8Array,
  agora: Date = new Date(),
): ResultadoAbrirLogin {
  const invalido = { ok: false, motivo: "invalido" } as const;
  if (typeof valor !== "string" || valor === "" || valor.length > MAX_VALOR_ACEITO) {
    return invalido;
  }
  if (!BASE64URL.test(valor)) return invalido;
  const bytes = Buffer.from(valor, "base64url");
  if (bytes.length <= 1 + BYTES_IV + BYTES_TAG || bytes[0] !== VERSAO) return invalido;

  const iv = bytes.subarray(1, 1 + BYTES_IV);
  const tag = bytes.subarray(1 + BYTES_IV, 1 + BYTES_IV + BYTES_TAG);
  const cifrado = bytes.subarray(1 + BYTES_IV + BYTES_TAG);

  let claro: Buffer;
  try {
    const decifra = createDecipheriv("aes-256-gcm", derivarChave(segredo), iv, {
      authTagLength: BYTES_TAG,
    });
    decifra.setAAD(aad());
    decifra.setAuthTag(tag);
    claro = Buffer.concat([decifra.update(cifrado), decifra.final()]);
  } catch {
    // Authentication failure: tampered value or another key.
    return invalido;
  }

  let json: unknown;
  try {
    json = JSON.parse(claro.toString("utf8"));
  } catch {
    return invalido;
  }
  const conteudo = lerConteudo(json);
  if (conteudo === undefined) return invalido;
  if (agora.getTime() / 1000 >= conteudo.expiraEmSeg) return { ok: false, motivo: "expirado" };
  return { ok: true, conteudo };
}
