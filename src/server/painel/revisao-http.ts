import "server-only";

import type { ClienteBackend } from "@/server/api/client";
import { falhou, ok, type Resultado } from "@/server/api/falhas";

import {
  MAX_DESLOCAMENTO_REVISOES,
  MAX_RODADA,
  type CandidataRevisao,
  type ItemFilaRevisao,
  type ItemRevisao,
  type OcorrenciaEmRevisao,
  type PaginaRevisoes,
  type ResultadoRevisao,
  type TokenSessao,
} from "./dominio";
import {
  campoDePaginaInvalido,
  contagem,
  ehId,
  ehObjeto,
  instante,
  inteiro,
  lerCategoria,
  lerImagem,
  lerResumo,
  lista,
  MAX_BAIRRO,
  MAX_ENDERECO,
  medida,
  textoNaoVazio,
  textoOpcional,
} from "./leitura-http";
import type { PainelRepositorio } from "./portas";

/**
 * HTTP adapter of the review operations (task WD4; panel API contract, "Reads",
 * "Mutations" and "Review rules"): list, detail and decision. Bearer of the caller's
 * session, fixed routes, ids appended only after validation; `redirect: "error"`,
 * timeouts, body cap and error mapping are the shared client's. Success bodies are
 * validated by hand: a missing or malformed field invalidates the whole answer, unknown
 * fields are ignored and never passed on. One request, never retried. Nothing is logged
 * here and `rotaLog` is a template (never an id, a tracking code or free text). The
 * tracking code is read only into the detail, never into list items. `RT`: not run
 * against the real backend.
 */

export type RevisaoDoPainel = Pick<
  PainelRepositorio,
  "revisoes" | "revisao" | "decidirRevisao"
>;

const ROTA_REVISOES = "/gestor/revisoes";
const ROTA_REVISAO_LOG = "/gestor/revisoes/:ocorrenciaId";

/**
 * Body cap of the review detail: the contract puts no cap on candidates, and up to
 * `MAX_CANDIDATAS` of them plus the escaped description can pass the client's 1 MiB default.
 */
export const LIMITE_CORPO_REVISAO_BYTES = 2 * 1_048_576;

/** Panel cap: above it the answer is invalid. */
const MAX_CANDIDATAS = 1000;
const MAX_IMAGENS_OCORRENCIA = 50;
/** Contract: at most 6 images per candidate. */
const MAX_IMAGENS_CANDIDATA = 6;
// Upper bounds in UTF-16 units.
const MAX_CODIGO = 64;
const MAX_DESCRICAO = 4000;

function ehRodada(valor: unknown): valor is number {
  return inteiro(valor, 1) && valor <= MAX_RODADA;
}

function ehPontuacao(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isFinite(valor);
}

// --- shapes ------------------------------------------------------------------

/** Built field by field: the `codigoRastreio` on the wire is never read here. */
function lerItem(json: unknown): ItemFilaRevisao | undefined {
  if (!ehObjeto(json)) return undefined;
  const { ocorrenciaId, criadoEm, candidatas } = json;
  const categoria = lerCategoria(json.categoria);
  if (!ehId(ocorrenciaId) || categoria === undefined) return undefined;
  if (!instante(criadoEm) || !contagem(candidatas)) return undefined;
  return { ocorrenciaId, categoria, criadoEm, candidatas };
}

function lerPagina(tamanho: number): (json: unknown) => PaginaRevisoes | undefined {
  return (json) => {
    if (!ehObjeto(json)) return undefined;
    const itens = lista(json.itens, tamanho, lerItem);
    const { total } = json;
    if (itens === undefined || !contagem(total)) return undefined;
    return { itens, total };
  };
}

function lerOcorrenciaEmRevisao(json: unknown): OcorrenciaEmRevisao | undefined {
  if (!ehObjeto(json)) return undefined;
  const { id, codigoRastreio, criadoEm, descricao, precisaoGps, identificada } = json;
  const categoria = lerCategoria(json.categoria);
  const imagens = lista(json.imagens, MAX_IMAGENS_OCORRENCIA, lerImagem);
  if (!ehId(id) || categoria === undefined || imagens === undefined) return undefined;
  if (!textoNaoVazio(codigoRastreio, MAX_CODIGO) || !instante(criadoEm)) return undefined;
  if (typeof descricao !== "string" || descricao.length > MAX_DESCRICAO) return undefined;
  // Optional fields are omitted when null; a present but bad value is invalid.
  if (precisaoGps !== undefined && !medida(precisaoGps)) return undefined;
  if (typeof identificada !== "boolean") return undefined;
  // Approximate address of the snapped point (backend V17), absent until filled; a bad one is dropped, not fatal.
  const endereco = textoOpcional(json.endereco, MAX_ENDERECO);
  const bairro = endereco === undefined ? undefined : textoOpcional(json.bairro, MAX_BAIRRO);
  return {
    id,
    codigoRastreio,
    categoria,
    criadoEm,
    descricao,
    ...(precisaoGps === undefined ? {} : { precisaoGps }),
    identificada,
    imagens,
    ...(endereco === undefined ? {} : { endereco }),
    ...(bairro === undefined ? {} : { bairro }),
  };
}

/** The candidate's `versao` is on the wire but no review operation sends it. */
function lerCandidata(json: unknown): CandidataRevisao | undefined {
  if (!ehObjeto(json)) return undefined;
  const { scoreLocalizacao, scoreImagem, scoreDescricao, scoreFinal } = json;
  const { distanciaMetros, raioMetros } = json;
  const demanda = lerResumo(json.demanda);
  const imagens = lista(json.imagens, MAX_IMAGENS_CANDIDATA, lerImagem);
  if (demanda === undefined || imagens === undefined) return undefined;
  if (!ehPontuacao(scoreLocalizacao) || !ehPontuacao(scoreFinal)) return undefined;
  if (scoreImagem !== undefined && !ehPontuacao(scoreImagem)) return undefined;
  if (scoreDescricao !== undefined && !ehPontuacao(scoreDescricao)) return undefined;
  if (!medida(distanciaMetros) || !medida(raioMetros)) return undefined;
  // The original report's text: omitted when null; a present but bad value is invalid, as on the occurrence.
  const { descricao } = json;
  if (descricao !== undefined && (typeof descricao !== "string" || descricao.length > MAX_DESCRICAO)) {
    return undefined;
  }
  return {
    demanda,
    scoreLocalizacao,
    ...(scoreImagem === undefined ? {} : { scoreImagem }),
    ...(scoreDescricao === undefined ? {} : { scoreDescricao }),
    scoreFinal,
    distanciaMetros,
    raioMetros,
    imagens,
    ...(descricao === undefined ? {} : { descricao }),
  };
}

/** The answer must be about the occurrence that was asked for. The backend's order is kept. */
function lerRevisao(idPedido: number): (json: unknown) => ItemRevisao | undefined {
  return (json) => {
    if (!ehObjeto(json)) return undefined;
    const { rodada } = json;
    const ocorrencia = lerOcorrenciaEmRevisao(json.ocorrencia);
    const candidatas = lista(json.candidatas, MAX_CANDIDATAS, lerCandidata);
    if (ocorrencia === undefined || ocorrencia.id !== idPedido) return undefined;
    if (!ehRodada(rodada) || candidatas === undefined) return undefined;
    // A repeated demanda would make the choice ambiguous.
    if (new Set(candidatas.map((c) => c.demanda.id)).size !== candidatas.length) return undefined;
    return { ocorrencia, rodada, candidatas };
  };
}

/**
 * `200 {demandaId}` of a decision that links the occurrence. With `esperada` (association)
 * the answer must name the chosen demanda.
 */
function lerDecisao(
  decisao: "ASSOCIAR" | "NOVA_DEMANDA",
  esperada?: number,
): (json: unknown, status: number) => ResultadoRevisao | undefined {
  return (json, status) => {
    if (status !== 200 || !ehObjeto(json)) return undefined;
    const { demandaId } = json;
    if (!ehId(demandaId)) return undefined;
    if (esperada !== undefined && demandaId !== esperada) return undefined;
    return { decisao, demandaId };
  };
}

// --- adapter -----------------------------------------------------------------

function recusado<T>(campo: string): Promise<Resultado<T>> {
  return Promise.resolve(falhou({ tipo: "requisicaoInvalida", campos: [campo] }));
}

/**
 * In a review `409 DEMANDA_ENCERRADA` is about the chosen candidate, not about the
 * occurrence having been decided: it becomes a refusal of `demandaId`.
 */
function recusaDeCandidataEncerrada<T>(resultado: Resultado<T>): Resultado<T> {
  if (resultado.ok) return resultado;
  const { falha } = resultado;
  if (falha.tipo !== "conflito" || falha.causa !== "demandaEncerrada") return resultado;
  return falhou({ tipo: "requisicaoInvalida", campos: ["demandaId"], causa: "demandaEncerrada" });
}

export function criarRevisaoHttp(cliente: ClienteBackend, token: TokenSessao): RevisaoDoPainel {
  return {
    revisoes({ pagina, tamanho }) {
      const invalido = campoDePaginaInvalido(pagina, tamanho);
      if (invalido !== undefined) return recusado(invalido);
      if ((pagina - 1) * tamanho > MAX_DESLOCAMENTO_REVISOES) return recusado("pagina");
      return cliente.requisitar({
        metodo: "GET",
        caminho: ROTA_REVISOES,
        rotaLog: ROTA_REVISOES,
        consulta: { pagina, tamanho },
        token,
        ler: lerPagina(tamanho),
      });
    },

    revisao(ocorrenciaId) {
      if (!ehId(ocorrenciaId)) return recusado("id");
      return cliente.requisitar({
        metodo: "GET",
        caminho: `${ROTA_REVISOES}/${ocorrenciaId}`,
        rotaLog: ROTA_REVISAO_LOG,
        limiteCorpoBytes: LIMITE_CORPO_REVISAO_BYTES,
        token,
        ler: lerRevisao(ocorrenciaId),
      });
    },

    async decidirRevisao(pedido) {
      const { ocorrenciaId, rodada } = pedido;
      if (!ehId(ocorrenciaId)) return recusado("ocorrenciaId");
      if (!ehRodada(rodada)) return recusado("rodada");
      if (pedido.decisao === "ASSOCIAR" && !ehId(pedido.demandaId)) return recusado("demandaId");

      const base = {
        metodo: "POST" as const,
        caminho: `${ROTA_REVISOES}/${ocorrenciaId}`,
        rotaLog: ROTA_REVISAO_LOG,
        token,
      };

      // Bodies are built field by field: nothing else the caller carries reaches the backend.
      if (pedido.decisao === "REPROCESSAR") {
        // `202` with an empty body: no reader, so nothing is parsed.
        const resposta = await cliente.requisitar({
          ...base,
          corpo: { decisao: pedido.decisao, rodada },
        });
        return resposta.ok
          ? ok<ResultadoRevisao>({ decisao: "REPROCESSAR" })
          : recusaDeCandidataEncerrada<ResultadoRevisao>(resposta);
      }

      const resposta = await cliente.requisitar(
        pedido.decisao === "ASSOCIAR"
          ? {
              ...base,
              corpo: { decisao: pedido.decisao, rodada, demandaId: pedido.demandaId },
              ler: lerDecisao(pedido.decisao, pedido.demandaId),
            }
          : {
              ...base,
              corpo: { decisao: pedido.decisao, rodada },
              ler: lerDecisao(pedido.decisao),
            },
      );
      return recusaDeCandidataEncerrada(resposta);
    },
  };
}
