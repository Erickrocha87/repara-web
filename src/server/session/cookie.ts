import "server-only";

/**
 * Attributes of the session cookie (spec AC-7).
 *
 * The `__Host-` prefix forces `Secure`, `Path=/` and no `Domain`, and the
 * browser also demands `Secure` on the `Set-Cookie` that DELETES such a cookie,
 * so clearing uses the same attributes (a plain `cookies().delete()` would be
 * ignored by the browser). `Secure` is never relaxed, not even in development:
 * Chromium and Firefox accept it on `http://localhost`; Safari and plain-http
 * LAN hosts do not (see `README.md` in this folder).
 */

export const NOME_COOKIE = "__Host-repara_painel";

/**
 * Short-lived sealed cookie of a Google sign-in in progress (`state`, PKCE
 * verifier, `vinculo`; spec AC-18). Same attributes as the session cookie
 * (`SameSite=Lax` so it comes back with Google's top-level redirect) and never
 * longer than 10 minutes, the life of the backend nonce.
 */
export const NOME_COOKIE_LOGIN = "__Host-repara_login";
export const MAX_AGE_LOGIN_SEG = 600;

export type OpcoesCookie = {
  httpOnly: true;
  secure: true;
  sameSite: "lax";
  path: "/";
  maxAge: number;
  expires?: Date;
};

export function opcoesDoCookie(maxAgeSeg: number): OpcoesCookie {
  return { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: maxAgeSeg };
}

export function opcoesParaLimpar(): OpcoesCookie {
  return { ...opcoesDoCookie(0), expires: new Date(0) };
}

/**
 * Whole seconds until `expiraEm` (ISO-8601 UTC), or `undefined` when it is not
 * a valid instant or is already past. The cookie lives no longer than the
 * backend session (AC-7).
 */
export function segundosAteExpirar(expiraEm: string, agora: Date): number | undefined {
  const instante = Date.parse(expiraEm);
  if (!Number.isFinite(instante)) return undefined;
  const segundos = Math.floor((instante - agora.getTime()) / 1000);
  return segundos > 0 ? segundos : undefined;
}
