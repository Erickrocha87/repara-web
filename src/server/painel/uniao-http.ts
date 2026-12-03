import "server-only";

import { limparTextoDeBusca } from "@/lib/format/busca";
import { contemCodigoRastreio } from "@/lib/format/codigo";
import type { ClienteBackend } from "@/server/api/client";
import { falhou, type Resultado } from "@/server/api/falhas";

import type { CandidataUniao, TokenSessao } from "./dominio";
import { contagem, ehId, ehObjeto, lerDetalhe, lerResumo, lista, medida } from "./leitura-http";
import type { PainelRepositorio } from "./portas";
import { lerVersao } from "./situacao-http";

/**
 * HTTP adapter of `candidatasUniao` and `unir` (task WD6; panel API contract, "Reads",
 * "Mutations", "Union effects" and "Client obligations"). Both routes need
 * `ADMINISTRADOR`; the backend's `403` is the authority. Bearer of the caller's session,
 * fixed routes, ids appended only after validation; `redirect: "error"`, timeouts, body
 * cap and error mapping are the shared client's. Success bodies are validated by hand: a
 * missing or malformed field invalidates the whole answer. One request, never retried:
 * a union is irreversible. Nothing is logged here and `rotaLog` is a template (never an
 * id or `q`). `RT`: not run against the real backend.
 */

export type UniaoDoPainel = Pick<PainelRepositorio, "candidatasUniao" | "unir">;

const ROTA_DEMANDAS = "/gestor/demandas";
const ROTA_CANDIDATAS_LOG = "/gestor/demandas/:id/candidatas-uniao";
const ROTA_UNIR_LOG = "/gestor/demandas/:id/unir";

/** Contract: at most 20 candidates. */
const MAX_CANDIDATAS_UNIAO = 20;

/** The `versao` travels inside `demanda`, next to the summary fields. */
function lerCandidata(json: unknown): CandidataUniao | undefined {
  if (!ehObjeto(json) || !ehObjeto(json.demanda)) return undefined;
  const { distanciaMetros } = json;
  const { versao } = json.demanda;
  const demanda = lerResumo(json.demanda);
  if (demanda === undefined || !contagem(versao) || !medida(distanciaMetros)) return undefined;
  // The domain token is a string; the union converts it back to a JSON integer.
  return { demanda, versao: String(versao), distanciaMetros };
}

function lerCandidatas(json: unknown): readonly CandidataUniao[] | undefined {
  return lista(json, MAX_CANDIDATAS_UNIAO, lerCandidata);
}

function recusado<T>(campo: string): Promise<Resultado<T>> {
  return Promise.resolve(falhou({ tipo: "requisicaoInvalida", campos: [campo] }));
}

/** The backend calls the search `q`; the panel's field is `busca`. */
function comCampoDaBusca<T>(resultado: Resultado<T>): Resultado<T> {
  if (resultado.ok) return resultado;
  const { falha } = resultado;
  if (falha.tipo !== "requisicaoInvalida" || !falha.campos.includes("q")) return resultado;
  return falhou({ tipo: "requisicaoInvalida", campos: ["busca"] });
}

export function criarUniaoHttp(cliente: ClienteBackend, token: TokenSessao): UniaoDoPainel {
  return {
    async candidatasUniao(demandaId, q) {
      if (!ehId(demandaId)) return recusado("id");
      let busca: string | undefined;
      if (q !== undefined && q.trim() !== "") {
        busca = limparTextoDeBusca(q);
        // Dropping the search would list candidates the manager did not ask for.
        if (busca === undefined) return recusado("busca");
        // A tracking code never goes into a URL (A-15). Checked after cleaning too:
        // dropping a character can join the two halves of a code.
        if (contemCodigoRastreio(q) || contemCodigoRastreio(busca)) return recusado("busca");
      }
      const resposta = await cliente.requisitar({
        metodo: "GET",
        caminho: `${ROTA_DEMANDAS}/${demandaId}/candidatas-uniao`,
        rotaLog: ROTA_CANDIDATAS_LOG,
        consulta: { q: busca },
        token,
        ler: lerCandidatas,
      });
      return comCampoDaBusca(resposta);
    },

    unir({ demandaId, origemId, versao, versaoOrigem }) {
      if (!ehId(demandaId)) return recusado("id");
      if (!ehId(origemId) || origemId === demandaId) return recusado("origemId");
      const versaoInteira = lerVersao(versao);
      if (versaoInteira === undefined) return recusado("versao");
      const versaoOrigemInteira = lerVersao(versaoOrigem);
      if (versaoOrigemInteira === undefined) return recusado("versaoOrigem");
      return cliente.requisitar({
        metodo: "POST",
        caminho: `${ROTA_DEMANDAS}/${demandaId}/unir`,
        rotaLog: ROTA_UNIR_LOG,
        // Built field by field: nothing else the caller carries reaches the backend.
        corpo: { origemId, versao: versaoInteira, versaoOrigem: versaoOrigemInteira },
        token,
        ler: lerDetalhe(demandaId),
      });
    },
  };
}
