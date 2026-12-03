import "server-only";

import type { ClienteBackend } from "@/server/api/client";
import { falhou, type Resultado } from "@/server/api/falhas";

import type { ResultadoCategoria, SepararOcorrencia, TokenSessao } from "./dominio";
import { ehId, ehObjeto } from "./leitura-http";
import type { PainelRepositorio } from "./portas";
import { lerVersao } from "./situacao-http";

/**
 * HTTP adapter of `separar` and `corrigirCategoria` (task WD5; panel API contract,
 * "Mutations", "Split and category effects" and "Client obligations"). Bearer of the
 * caller's session, fixed routes, ids appended only after validation; `redirect: "error"`,
 * mutation timeout, body cap and error mapping are the shared client's, and failures are
 * returned as mapped. One request, never retried. The backend is the authority on
 * ownership, concurrency and the demanda's state. Nothing is logged here and `rotaLog` is
 * a template (never an id). `RT`: not run against the real backend.
 */

export type OcorrenciaDoPainel = Pick<PainelRepositorio, "separar" | "corrigirCategoria">;

const ROTA_OCORRENCIAS = "/gestor/ocorrencias";
const ROTA_SEPARAR_LOG = "/gestor/ocorrencias/:id/separar";
const ROTA_CATEGORIA_LOG = "/gestor/ocorrencias/:id/categoria";

/** `categoriaId` is a 32-bit integer on the backend. */
const MAX_CATEGORIA_ID = 2_147_483_647;

function recusado<T>(campo: string): Promise<Resultado<T>> {
  return Promise.resolve(falhou({ tipo: "requisicaoInvalida", campos: [campo] }));
}

/** The checks both operations share: either the field to refuse or the `versao` to send. */
function conferirPedido({
  ocorrenciaId,
  demandaId,
  versao,
}: SepararOcorrencia): { campo: string } | { versaoInteira: number } {
  if (!ehId(ocorrenciaId)) return { campo: "id" };
  if (!ehId(demandaId)) return { campo: "demandaId" };
  const versaoInteira = lerVersao(versao);
  return versaoInteira === undefined ? { campo: "versao" } : { versaoInteira };
}

/** The new demanda cannot be the one the occurrence left. */
function lerSeparacao(
  demandaId: number,
): (json: unknown) => { demandaNovaId: number } | undefined {
  return (json) => {
    if (!ehObjeto(json)) return undefined;
    const { demandaNovaId } = json;
    if (!ehId(demandaNovaId) || demandaNovaId === demandaId) return undefined;
    return { demandaNovaId };
  };
}

/**
 * `200 {reavaliacao: false, demandaId}` must name the demanda that was sent. With `true`
 * the occurrence has no demanda, so any `demandaId` is ignored.
 */
function lerCorrecao(
  demandaId: number,
): (json: unknown, status: number) => ResultadoCategoria | undefined {
  return (json, status) => {
    if (status !== 200 || !ehObjeto(json)) return undefined;
    if (json.reavaliacao === true) return { reavaliacao: true };
    if (json.reavaliacao !== false || json.demandaId !== demandaId) return undefined;
    return { reavaliacao: false, demandaId };
  };
}

export function criarOcorrenciaHttp(
  cliente: ClienteBackend,
  token: TokenSessao,
): OcorrenciaDoPainel {
  return {
    separar(pedido) {
      const conferido = conferirPedido(pedido);
      if ("campo" in conferido) return recusado(conferido.campo);
      const { ocorrenciaId, demandaId } = pedido;
      return cliente.requisitar({
        metodo: "POST",
        caminho: `${ROTA_OCORRENCIAS}/${ocorrenciaId}/separar`,
        rotaLog: ROTA_SEPARAR_LOG,
        // Built field by field: nothing else the caller carries reaches the backend.
        corpo: { demandaId, versao: conferido.versaoInteira },
        token,
        ler: lerSeparacao(demandaId),
      });
    },

    corrigirCategoria(pedido) {
      const conferido = conferirPedido(pedido);
      if ("campo" in conferido) return recusado(conferido.campo);
      const { ocorrenciaId, demandaId, categoriaId } = pedido;
      if (!ehId(categoriaId) || categoriaId > MAX_CATEGORIA_ID) return recusado("categoriaId");
      return cliente.requisitar({
        metodo: "POST",
        caminho: `${ROTA_OCORRENCIAS}/${ocorrenciaId}/categoria`,
        rotaLog: ROTA_CATEGORIA_LOG,
        corpo: { demandaId, categoriaId, versao: conferido.versaoInteira },
        token,
        ler: lerCorrecao(demandaId),
      });
    },
  };
}
