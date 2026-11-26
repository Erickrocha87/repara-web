import "server-only";

import type { FotoBytes } from "./dominio";

/**
 * Rules a photo must meet, shared by the HTTP adapter (`foto-http.ts`) and the proxy
 * (`fotos.ts`), which checks again whatever the repository returned.
 */

/** Photos are re-encoded by the backend and it refuses to serve one above 16 MiB (API contract, photo route). */
export const MAX_BYTES_FOTO = 16 * 1024 * 1024;

function comecaCom(bytes: Uint8Array, assinatura: readonly number[]): boolean {
  return assinatura.every((valor, indice) => bytes[indice] === valor);
}

/** The allow-listed type behind a media type text, or `undefined`. */
export function lerTipoDeFoto(valor: string): FotoBytes["contentType"] | undefined {
  return valor === "image/jpeg" || valor === "image/png" ? valor : undefined;
}

/**
 * Whether the type is allowed and the bytes really are what it says (JPEG `FF D8 FF`,
 * PNG signature). Empty bytes match nothing.
 */
export function bytesCombinamComTipo(foto: FotoBytes): boolean {
  switch (foto.contentType) {
    case "image/jpeg":
      return comecaCom(foto.bytes, [0xff, 0xd8, 0xff]);
    case "image/png":
      return comecaCom(foto.bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    default:
      return false;
  }
}
