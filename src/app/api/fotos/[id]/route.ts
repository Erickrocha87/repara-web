import { servirFoto } from "@/server/painel/fotos";

/**
 * Photo proxy (spec T9). `servirFoto` runs the session check (DAL) as its first
 * step, validates the id and streams the bytes through this server; see
 * `src/server/painel/fotos.ts`. GET only: no other method is exported, so Next
 * answers 405 for the rest. Reading the cookie in the DAL makes it request-time.
 */
export function GET(_request: Request, contexto: { params: Promise<{ id: string }> }): Promise<Response> {
  return servirFoto(contexto.params);
}
