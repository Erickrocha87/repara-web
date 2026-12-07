import "server-only";

import { criarClienteBackend } from "@/server/api/client";

import { criarAdministracaoHttp } from "./administracao-http";
import { criarPerfilHttp } from "./perfil-http";
import { criarAutenticacaoHttp } from "./autenticacao-http";
import { criarFotoHttp } from "./foto-http";
import { criarLeituraHttp } from "./leitura-http";
import { criarOcorrenciaHttp } from "./ocorrencia-http";
import type { Painel, PainelRepositorio } from "./portas";
import { criarRevisaoHttp } from "./revisao-http";
import { criarSituacaoHttp } from "./situacao-http";
import { criarUniaoHttp } from "./uniao-http";

/**
 * The `api` mode panel (task WD7): the HTTP adapters composed behind the ports. One
 * backend client serves every session; the repository and the administration are bound to
 * the session token they are created with. The adapters are stateless. No log sink is
 * wired. `RT`: not run against the real backend.
 */

export type OpcoesPainelHttp = {
  /** Validated base URL (see `config.ts`). */
  apiBaseUrl: string;
  /** `PAINEL_CHAVE_IP`: server only. Without it no client IP is sent. */
  chaveIp?: string;
};

export function criarPainelHttp(
  { apiBaseUrl, chaveIp }: OpcoesPainelHttp,
  // The global `fetch` is looked up at call time (Next's server `fetch`).
  fetchDoBackend: typeof fetch = (...argumentos) => globalThis.fetch(...argumentos),
): Painel {
  const cliente = criarClienteBackend({
    baseUrl: apiBaseUrl,
    fetch: fetchDoBackend,
    chavePainel: chaveIp,
  });
  return {
    modo: "api",
    autenticacao: criarAutenticacaoHttp(cliente),
    repositorioPara: (token) =>
      // `satisfies` makes a port method without an adapter a compile error.
      ({
        ...criarLeituraHttp(cliente, token),
        // Photos are not JSON: this adapter has its own fetch on the same origin.
        ...criarFotoHttp({ baseUrl: apiBaseUrl, fetch: fetchDoBackend }, token),
        ...criarSituacaoHttp(cliente, token),
        ...criarRevisaoHttp(cliente, token),
        ...criarOcorrenciaHttp(cliente, token),
        ...criarUniaoHttp(cliente, token),
      }) satisfies PainelRepositorio,
    administracaoPara: (token) => criarAdministracaoHttp(cliente, token),
    perfilPara: (token) => criarPerfilHttp(cliente, { baseUrl: apiBaseUrl, fetch: fetchDoBackend }, token),
  };
}
