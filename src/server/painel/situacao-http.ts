import "server-only";

import type { ClienteBackend } from "@/server/api/client";
import { falhou, type Resultado } from "@/server/api/falhas";

import type { TokenSessao } from "./dominio";
import { ehId, lerDetalhe } from "./leitura-http";
import type { PainelRepositorio } from "./portas";

/**
 * HTTP adapter of `alterarSituacao` (task WD3; panel API contract, "Mutations" and
 * "Status rules"). Bearer of the caller's session, fixed route, id appended only after
 * validation; `redirect: "error"`, mutation timeout, body cap and error mapping are the
 * shared client's. One request, never retried. The backend is the authority on
 * concurrency, transitions, protocol and reason: the text is sent as received. Nothing is
 * logged here and `rotaLog` is a template (never the id, protocol or reason). `RT`: not
 * run against the real backend.
 */

export type SituacaoDoPainel = Pick<PainelRepositorio, "alterarSituacao">;

const ROTA_DEMANDAS = "/gestor/demandas";
const ROTA_SITUACAO_LOG = "/gestor/demandas/:id/situacao";

const INTEIRO_CANONICO = /^(0|[1-9][0-9]*)$/;

/** The domain `versao` back as the JSON integer the backend requires. */
export function lerVersao(versao: string): number | undefined {
  if (!INTEIRO_CANONICO.test(versao)) return undefined;
  const numero = Number(versao);
  return Number.isSafeInteger(numero) ? numero : undefined;
}

function recusado<T>(campo: string): Promise<Resultado<T>> {
  return Promise.resolve(falhou({ tipo: "requisicaoInvalida", campos: [campo] }));
}

export function criarSituacaoHttp(cliente: ClienteBackend, token: TokenSessao): SituacaoDoPainel {
  return {
    alterarSituacao({ demandaId, status, versao, numeroProtocolo, motivo }) {
      if (!ehId(demandaId)) return recusado("id");
      const versaoInteira = lerVersao(versao);
      if (versaoInteira === undefined) return recusado("versao");
      return cliente.requisitar({
        metodo: "POST",
        caminho: `${ROTA_DEMANDAS}/${demandaId}/situacao`,
        rotaLog: ROTA_SITUACAO_LOG,
        // Built field by field: nothing else the caller carries reaches the backend.
        corpo: {
          status,
          versao: versaoInteira,
          ...(numeroProtocolo === undefined ? {} : { numeroProtocolo }),
          ...(motivo === undefined ? {} : { motivo }),
        },
        token,
        ler: lerDetalhe(demandaId),
      });
    },
  };
}
