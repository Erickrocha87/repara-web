import "server-only";

import { isIP } from "node:net";

/**
 * Client IP derivation for the backend's per-IP limits (spec AC-12). The IP is
 * only ever read from `x-forwarded-for`, and only when `PAINEL_IP_CLIENTE` is
 * `vercel`. The value is never logged and never read from the browser's own
 * `X-Repara-*` headers.
 */

export type ModoIpCliente = "desligado" | "vercel";

const MAX_CARACTERES_IP = 45;

/**
 * Returns the IP when `valor` is exactly one IPv4 or IPv6 literal after trim.
 * A list (comma), a zone id, a port, brackets or anything else gives
 * `undefined` ("no IP").
 */
export function lerIpUnico(valor: string | null | undefined): string | undefined {
  if (valor === null || valor === undefined) return undefined;
  const ip = valor.trim();
  if (ip === "" || ip.length > MAX_CARACTERES_IP) return undefined;
  if (!/^[0-9A-Fa-f:.]+$/.test(ip)) return undefined;
  return isIP(ip) === 0 ? undefined : ip;
}

/** IP to forward to the backend for the received request, or `undefined`. */
export function ipDoCliente(
  cabecalhos: Pick<Headers, "get">,
  modo: ModoIpCliente,
): string | undefined {
  if (modo !== "vercel") return undefined;
  return lerIpUnico(cabecalhos.get("x-forwarded-for"));
}
