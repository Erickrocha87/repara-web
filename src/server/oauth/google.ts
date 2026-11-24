import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

import type { ConfigGoogle } from "@/server/config";

/**
 * Google OAuth 2.0 authorization code flow with PKCE, run by the BFF (spec AC-18).
 * No third-party script and no library: the browser only follows redirects, the
 * ID token goes from Google to this server and from here to the backend, which
 * verifies it. Endpoints and parameters: Google "OpenID Connect" and "OAuth 2.0
 * for Web Server Applications" (authorization endpoint `v2/auth`, token endpoint
 * `oauth2.googleapis.com/token`, `code_challenge_method=S256`, RFC 7636).
 *
 * The client secret only appears in the token request body, never in a URL, a
 * log, an error or a message. Nothing returned by Google reaches the screen.
 */

export const ENDPOINT_AUTORIZACAO = "https://accounts.google.com/o/oauth2/v2/auth";
export const ENDPOINT_TOKEN = "https://oauth2.googleapis.com/token";
export const CAMINHO_RETORNO = "/entrar/google/retorno";
export const ESCOPO = "openid email";
export const TIMEOUT_TROCA_MS = 5_000;
/** Largest ID token the backend accepts (`LoginGestorRequest`). */
export const MAX_ID_TOKEN = 4096;
const MAX_CORPO_RESPOSTA = 65_536;
const FORMATO_JWT = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const FORMATO_CODIGO = /^[A-Za-z0-9._~/+-]{1,2048}$/;

/** Random URL-safe value of `bytes` bytes (43 characters for 32). */
function aleatorio(bytes: number): string {
  return randomBytes(bytes).toString("base64url");
}

export function gerarState(): string {
  return aleatorio(32);
}

/** RFC 7636 code verifier: 32 random bytes give 43 base64url characters. */
export function gerarVerificador(): string {
  return aleatorio(32);
}

/** `code_challenge` for `code_challenge_method=S256`. */
export function desafioS256(verificador: string): string {
  return createHash("sha256").update(verificador, "ascii").digest("base64url");
}

/** Constant-time comparison of two strings of any length. */
export function textosIguais(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a, "utf8").digest();
  const hb = createHash("sha256").update(b, "utf8").digest();
  return timingSafeEqual(ha, hb);
}

/** The redirect URI registered at Google: fixed, built from the configured public origin. */
export function urlDeRetorno(urlPublica: string): string {
  return `${urlPublica}${CAMINHO_RETORNO}`;
}

export function codigoPareceValido(code: string | null): code is string {
  return code !== null && FORMATO_CODIGO.test(code);
}

export type EntradaDaAutorizacao = {
  google: Pick<ConfigGoogle, "clientId" | "urlPublica">;
  /** The backend nonce, passed through as the OIDC `nonce`. */
  nonce: string;
  state: string;
  verificador: string;
};

/** Where the browser is sent to sign in with Google. */
export function urlDeAutorizacao(entrada: EntradaDaAutorizacao): string {
  const params = new URLSearchParams({
    client_id: entrada.google.clientId,
    redirect_uri: urlDeRetorno(entrada.google.urlPublica),
    response_type: "code",
    scope: ESCOPO,
    nonce: entrada.nonce,
    state: entrada.state,
    code_challenge: desafioS256(entrada.verificador),
    code_challenge_method: "S256",
    prompt: "select_account",
  });
  return `${ENDPOINT_AUTORIZACAO}?${params.toString()}`;
}

async function lerCorpoLimitado(resposta: Response): Promise<string | undefined> {
  if (resposta.body === null) return "";
  const leitor = resposta.body.getReader();
  const decodificador = new TextDecoder();
  let total = 0;
  let texto = "";
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_CORPO_RESPOSTA) {
      await leitor.cancel().catch(() => undefined);
      return undefined;
    }
    texto += decodificador.decode(value, { stream: true });
  }
  return texto + decodificador.decode();
}

export type EntradaDaTroca = {
  google: ConfigGoogle;
  code: string;
  verificador: string;
};

/**
 * Exchanges the authorization code for tokens and returns only the ID token, or
 * `undefined` for ANY failure (network, timeout, redirect, non-2xx, oversize,
 * malformed body, missing or malformed `id_token`). The caller shows its own text.
 * The call has a 5 s limit and never follows a redirect.
 */
export async function trocarCodigo(
  entrada: EntradaDaTroca,
  executar: typeof fetch = fetch,
): Promise<string | undefined> {
  const corpo = new URLSearchParams({
    grant_type: "authorization_code",
    code: entrada.code,
    client_id: entrada.google.clientId,
    client_secret: entrada.google.clientSecret,
    redirect_uri: urlDeRetorno(entrada.google.urlPublica),
    code_verifier: entrada.verificador,
  });
  let status: number;
  let texto: string | undefined;
  try {
    const resposta = await executar(ENDPOINT_TOKEN, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: corpo.toString(),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_TROCA_MS),
    });
    status = resposta.status;
    texto = await lerCorpoLimitado(resposta);
  } catch {
    return undefined;
  }
  if (status < 200 || status > 299 || texto === undefined) return undefined;
  let json: unknown;
  try {
    json = JSON.parse(texto);
  } catch {
    return undefined;
  }
  if (typeof json !== "object" || json === null) return undefined;
  const idToken: unknown = Reflect.get(json, "id_token");
  if (typeof idToken !== "string" || idToken.length > MAX_ID_TOKEN) return undefined;
  if (!FORMATO_JWT.test(idToken)) return undefined;
  return alvoEEmissorConferem(idToken, entrada.google.clientId) ? idToken : undefined;
}

const EMISSORES_GOOGLE: readonly string[] = ["https://accounts.google.com", "accounts.google.com"];

/**
 * Cheap early refusal only: the payload is decoded WITHOUT verifying the signature, so
 * it proves nothing. The backend still verifies the token. `aud` (a string, or a list
 * containing the client id) and `iss` must match; the token is never logged.
 */
function alvoEEmissorConferem(idToken: string, clientId: string): boolean {
  try {
    const carga = idToken.split(".")[1] ?? "";
    const json: unknown = JSON.parse(Buffer.from(carga, "base64url").toString("utf8"));
    if (typeof json !== "object" || json === null) return false;
    const aud: unknown = Reflect.get(json, "aud");
    const iss: unknown = Reflect.get(json, "iss");
    const audOk = Array.isArray(aud) ? aud.includes(clientId) : aud === clientId;
    return audOk && typeof iss === "string" && EMISSORES_GOOGLE.includes(iss);
  } catch {
    return false;
  }
}
