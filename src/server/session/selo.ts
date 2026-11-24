import "server-only";

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

import type { Gestor, Papel, TokenSessao } from "@/server/painel/dominio";

/**
 * Sealed session cookie value (spec ADR-W2, AC-7): AES-256-GCM from `node:crypto`,
 * no dependency. The content is the backend token, the expiry and `{nome, papel}`.
 *
 * Wire format (base64url): `version(1) | iv(12) | tag(16) | ciphertext`. The
 * version and a fixed label are authenticated as AAD. The 256-bit key is derived
 * with HKDF-SHA256 from `PAINEL_SESSION_SECRET` (at least 32 bytes, so the raw
 * secret never is the cipher key and a longer secret is accepted).
 *
 * Nothing here logs, and errors never carry the value, the key or the content.
 */

export type ConteudoSessao = {
  token: TokenSessao;
  /** Expiry of the backend session, epoch seconds. */
  expiraEmSeg: number;
  gestor: Gestor;
};

export type ResultadoAbrir =
  | { ok: true; conteudo: ConteudoSessao }
  | { ok: false; motivo: "invalida" | "expirada" };

const VERSAO = 1;
const BYTES_IV = 12;
const BYTES_TAG = 16;
const ROTULO = Buffer.from("repara-painel-sessao:v1", "utf8");
const INFO_HKDF = Buffer.from("repara-painel-sessao-chave:v1", "utf8");
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const PAPEIS: readonly Papel[] = ["SERVIDOR_PUBLICO", "ADMINISTRADOR", "USUARIO"];

/** Largest cookie value this module emits (browsers cap a whole cookie near 4096 bytes). */
export const MAX_VALOR_EMITIDO = 3800;
/** Largest value `abrir` even tries to decode. */
export const MAX_VALOR_ACEITO = 4096;

/** The sealed value would not fit in a cookie. Carries no content. */
export class SessaoGrandeDemaisError extends Error {
  constructor() {
    super("A sessão selada excede o tamanho máximo de um cookie.");
    this.name = "SessaoGrandeDemaisError";
  }
}

function derivarChave(segredo: Uint8Array): Buffer {
  return Buffer.from(hkdfSync("sha256", segredo, Buffer.alloc(0), INFO_HKDF, 32));
}

function aad(): Buffer {
  return Buffer.concat([Buffer.from([VERSAO]), ROTULO]);
}

/** Seals `conteudo`. Throws `SessaoGrandeDemaisError` when the value is too large. */
export function selar(conteudo: ConteudoSessao, segredo: Uint8Array): string {
  const claro = Buffer.from(
    JSON.stringify({
      t: conteudo.token,
      e: conteudo.expiraEmSeg,
      n: conteudo.gestor.nome,
      p: conteudo.gestor.papel,
    }),
    "utf8",
  );
  const iv = randomBytes(BYTES_IV);
  const cifra = createCipheriv("aes-256-gcm", derivarChave(segredo), iv, {
    authTagLength: BYTES_TAG,
  });
  cifra.setAAD(aad());
  const cifrado = Buffer.concat([cifra.update(claro), cifra.final()]);
  const valor = Buffer.concat([
    Buffer.from([VERSAO]),
    iv,
    cifra.getAuthTag(),
    cifrado,
  ]).toString("base64url");
  if (valor.length > MAX_VALOR_EMITIDO) throw new SessaoGrandeDemaisError();
  return valor;
}

function lerConteudo(json: unknown): ConteudoSessao | undefined {
  if (typeof json !== "object" || json === null) return undefined;
  const t: unknown = Reflect.get(json, "t");
  const e: unknown = Reflect.get(json, "e");
  const n: unknown = Reflect.get(json, "n");
  const p: unknown = Reflect.get(json, "p");
  if (typeof t !== "string" || t === "") return undefined;
  if (typeof e !== "number" || !Number.isSafeInteger(e) || e <= 0) return undefined;
  if (typeof n !== "string" || n === "") return undefined;
  const papel = PAPEIS.find((candidato) => candidato === p);
  if (papel === undefined) return undefined;
  return { token: t, expiraEmSeg: e, gestor: { nome: n, papel } };
}

/**
 * Opens a cookie value. Anything that is not an authentic, well-formed seal made
 * with `segredo` is `invalida` (tampering, another key, garbage, oversize);
 * an authentic seal past its expiry is `expirada`. Callers treat both as "no session".
 */
export function abrir(
  valor: string | undefined,
  segredo: Uint8Array,
  agora: Date = new Date(),
): ResultadoAbrir {
  const invalida = { ok: false, motivo: "invalida" } as const;
  if (typeof valor !== "string" || valor === "" || valor.length > MAX_VALOR_ACEITO) {
    return invalida;
  }
  if (!BASE64URL.test(valor)) return invalida;
  const bytes = Buffer.from(valor, "base64url");
  if (bytes.length <= 1 + BYTES_IV + BYTES_TAG || bytes[0] !== VERSAO) return invalida;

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
    return invalida;
  }

  let json: unknown;
  try {
    json = JSON.parse(claro.toString("utf8"));
  } catch {
    return invalida;
  }
  const conteudo = lerConteudo(json);
  if (conteudo === undefined) return invalida;
  if (agora.getTime() / 1000 >= conteudo.expiraEmSeg) {
    return { ok: false, motivo: "expirada" };
  }
  return { ok: true, conteudo };
}
