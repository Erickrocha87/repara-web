import "server-only";

import { limparTextoDeBusca } from "@/lib/format/busca";
import type { ClienteBackend } from "@/server/api/client";
import { falhou, type Resultado } from "@/server/api/falhas";

import {
  MAX_DESLOCAMENTO_FILA,
  MAX_TAMANHO_PAGINA,
  type Categoria,
  type Contadores,
  type DemandaDetalhe,
  type DemandaResumo,
  type EventoHistorico,
  type DemandaNoMapa,
  type ImagemRef,
  type MapaDemandas,
  type Ocorrencia,
  type OrigemOcorrencia,
  type PaginaFila,
  type PaginaOcorrencias,
  type Posicao,
  type StatusDemanda,
  type TokenSessao,
  type UniaoDemanda,
} from "./dominio";
import type { PainelRepositorio } from "./portas";

/**
 * HTTP adapter of the READ operations of `PainelRepositorio` (task WD1; panel API
 * contract, "Reads"): counters, categories, queue, lookup by tracking code, demanda
 * detail and occurrences. Bearer of the caller's session, fixed routes, ids appended
 * only after validation; `redirect: "error"`, timeout, body cap and error mapping are
 * the shared client's. Success bodies are validated by hand: a missing or malformed
 * field invalidates the whole answer, unknown fields are ignored and never passed on.
 * The client IP is not sent: these limits are per session. Nothing is logged here and
 * `rotaLog` is always a template (never an id, `q` or a code). `RT`: not run against
 * the real backend.
 */

export type LeituraDoPainel = Pick<
  PainelRepositorio,
  | "suportaBairro"
  | "contadores"
  | "categorias"
  | "fila"
  | "demandaPorCodigo"
  | "demanda"
  | "ocorrencias"
  | "mapa"
>;

const ROTA_CONTADORES = "/gestor/contadores";
const ROTA_CATEGORIAS = "/gestor/categorias";
const ROTA_DEMANDAS = "/gestor/demandas";
const ROTA_POR_CODIGO = "/gestor/demandas/por-codigo";
const ROTA_DEMANDA_LOG = "/gestor/demandas/:id";
const ROTA_OCORRENCIAS_LOG = "/gestor/demandas/:id/ocorrencias";
const ROTA_MAPA = "/gestor/demandas/mapa";

/** Demandas asked for the map (backend default 500, maximum 1000). */
export const LIMITE_MAPA = 1000;
/** Body cap of the map: 1000 items of about 300 bytes. */
const LIMITE_CORPO_MAPA_BYTES = 2 * 1_048_576;

/**
 * Body cap of the occurrence page. 100 descriptions of 2000 characters, each escaped as
 * `\uXXXX` (6 bytes), are about 1.2 MB, above the client's 1 MiB default.
 */
export const LIMITE_CORPO_OCORRENCIAS_BYTES = 2 * 1_048_576;

const MAX_CODIGO = 64;
const MAX_CATEGORIAS = 1000;
const MAX_EVENTOS = 10_000;
const MAX_UNIOES = 10_000;
const MAX_TRANSICOES = 20;
const MAX_IMAGENS = 50;
// Upper bounds in UTF-16 units: twice the backend column sizes (counted in characters).
const MAX_CODIGO_CATEGORIA = 100;
const MAX_NOME = 240;
const MAX_PROTOCOLO = 100;
const MAX_DESCRICAO = 4000;
const MAX_MOTIVO = 1000;

const INSTANTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$/;

const STATUS: readonly StatusDemanda[] = ["ABERTA", "EM_ANDAMENTO", "RESOLVIDA", "REJEITADA"];
const ORIGENS: readonly OrigemOcorrencia[] = ["AUTOMATICA", "REVISAO", "MANUAL"];

// --- field readers -----------------------------------------------------------

export function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

export function inteiro(valor: unknown, minimo: number): valor is number {
  return typeof valor === "number" && Number.isSafeInteger(valor) && valor >= minimo;
}

/** A database id: a positive integer that JSON parsing kept exact. */
export function ehId(valor: unknown): valor is number {
  return inteiro(valor, 1);
}

export function contagem(valor: unknown): valor is number {
  return inteiro(valor, 0);
}

export function medida(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isFinite(valor) && valor >= 0;
}

export function textoNaoVazio(valor: unknown, maximo: number): valor is string {
  return typeof valor === "string" && valor !== "" && valor.length <= maximo;
}

export function instante(valor: unknown): valor is string {
  return typeof valor === "string" && INSTANTE.test(valor) && Number.isFinite(Date.parse(valor));
}

/** Reads every element with `ler`; `undefined` when it is not a list, too long or any item is bad. */
export function lista<T>(
  valor: unknown,
  maximo: number,
  ler: (item: unknown) => T | undefined,
): T[] | undefined {
  if (!Array.isArray(valor) || valor.length > maximo) return undefined;
  const itens: T[] = [];
  for (const bruto of valor as unknown[]) {
    const item = ler(bruto);
    if (item === undefined) return undefined;
    itens.push(item);
  }
  return itens;
}

// --- shapes ------------------------------------------------------------------

function lerContadores(json: unknown): Contadores | undefined {
  if (!ehObjeto(json)) return undefined;
  const { demandasNaoEncerradas, revisoes } = json;
  if (!contagem(demandasNaoEncerradas) || !contagem(revisoes)) return undefined;
  return { demandasNaoEncerradas, revisoes };
}

export function lerCategoria(json: unknown): Categoria | undefined {
  if (!ehObjeto(json)) return undefined;
  const { id, codigo, nome } = json;
  if (!ehId(id)) return undefined;
  if (!textoNaoVazio(codigo, MAX_CODIGO_CATEGORIA)) return undefined;
  if (!textoNaoVazio(nome, MAX_NOME)) return undefined;
  return { id, codigo, nome };
}

function lerStatus(valor: unknown): StatusDemanda | undefined {
  return STATUS.find((status) => status === valor);
}

/** Longest approximate street and neighbourhood (the backend's columns, V16). */
export const MAX_ENDERECO = 160;
export const MAX_BAIRRO = 120;

/** A trimmed, non-blank text within the limit; anything else is `undefined`. */
export function textoOpcional(valor: unknown, maximo: number): string | undefined {
  if (typeof valor !== "string") return undefined;
  const limpo = valor.trim();
  return limpo !== "" && limpo.length <= maximo ? limpo : undefined;
}

/**
 * `DemandaResumo`. `atualizadoEm` is on the wire but not in the domain. `endereco` and `bairro` are the
 * approximate address of the snapped point (backend V16, absent until looked up); a bad one is dropped, not
 * fatal: it only decorates the row, like the mini-map's position.
 */
export function lerResumo(json: unknown): DemandaResumo | undefined {
  if (!ehObjeto(json)) return undefined;
  const { id, relatos, criadoEm, encerradoEm, numeroProtocolo } = json;
  const endereco = textoOpcional(json.endereco, MAX_ENDERECO);
  const bairro = endereco === undefined ? undefined : textoOpcional(json.bairro, MAX_BAIRRO);
  const categoria = lerCategoria(json.categoria);
  const status = lerStatus(json.status);
  if (!ehId(id) || categoria === undefined || status === undefined) return undefined;
  if (!contagem(relatos) || !instante(criadoEm)) return undefined;
  // Optional fields are omitted when null; a present but bad value is invalid.
  if (encerradoEm !== undefined && !instante(encerradoEm)) return undefined;
  if (numeroProtocolo !== undefined && !textoNaoVazio(numeroProtocolo, MAX_PROTOCOLO)) {
    return undefined;
  }
  return {
    id,
    categoria,
    status,
    relatos,
    criadoEm,
    ...(encerradoEm === undefined ? {} : { encerradoEm }),
    ...(numeroProtocolo === undefined ? {} : { numeroProtocolo }),
    ...(endereco === undefined ? {} : { endereco }),
    ...(bairro === undefined ? {} : { bairro }),
  };
}

function lerFila(tamanho: number): (json: unknown) => PaginaFila | undefined {
  return (json) => {
    if (!ehObjeto(json) || !ehObjeto(json.totaisPorAba)) return undefined;
    const itens = lista(json.itens, tamanho, lerResumo);
    const { total } = json;
    const { abertas, encerradas } = json.totaisPorAba;
    if (itens === undefined || !contagem(total)) return undefined;
    if (!contagem(abertas) || !contagem(encerradas)) return undefined;
    return { itens, total, totaisPorAba: { abertas, encerradas } };
  };
}

function lerEvento(json: unknown): EventoHistorico | undefined {
  if (!ehObjeto(json)) return undefined;
  const { em, gestorNome, motivo } = json;
  const status = lerStatus(json.status);
  if (status === undefined || !instante(em)) return undefined;
  const statusAnterior = lerStatus(json.statusAnterior);
  if (json.statusAnterior !== undefined && statusAnterior === undefined) return undefined;
  if (gestorNome !== undefined && !textoNaoVazio(gestorNome, MAX_NOME)) return undefined;
  if (motivo !== undefined && !textoNaoVazio(motivo, MAX_MOTIVO)) return undefined;
  return {
    status,
    ...(statusAnterior === undefined ? {} : { statusAnterior }),
    em,
    ...(gestorNome === undefined ? {} : { gestorNome }),
    ...(motivo === undefined ? {} : { motivo }),
  };
}

/**
 * A status this panel does not know cannot be offered, so it is left out (the contract
 * asks to tolerate new enum values); a non-string is a malformed answer.
 */
function lerTransicoes(valor: unknown): StatusDemanda[] | undefined {
  if (!Array.isArray(valor) || valor.length > MAX_TRANSICOES) return undefined;
  const brutas = valor as unknown[];
  if (!brutas.every((item) => typeof item === "string")) return undefined;
  return brutas.flatMap((item) => lerStatus(item) ?? []);
}

/** One direct absorption of a union (`unioes[]`, contract "Reads" / `DemandaDetalhe`). */
function lerUniao(json: unknown): UniaoDemanda | undefined {
  if (!ehObjeto(json)) return undefined;
  const { demandaId, numeroProtocolo, em, gestorNome } = json;
  if (!ehId(demandaId) || !instante(em) || !textoNaoVazio(gestorNome, MAX_NOME)) return undefined;
  // Optional fields are omitted when null; a present but bad value is invalid.
  if (numeroProtocolo !== undefined && !textoNaoVazio(numeroProtocolo, MAX_PROTOCOLO)) {
    return undefined;
  }
  return {
    demandaId,
    ...(numeroProtocolo === undefined ? {} : { numeroProtocolo }),
    em,
    gestorNome,
  };
}

/** A WGS-84 position; `undefined` when either coordinate is missing or out of range. */
export function lerPosicao(latitude: unknown, longitude: unknown): Posicao | undefined {
  if (typeof latitude !== "number" || !Number.isFinite(latitude) || Math.abs(latitude) > 90) {
    return undefined;
  }
  if (typeof longitude !== "number" || !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
    return undefined;
  }
  return { latitude, longitude };
}

function lerItemMapa(json: unknown): DemandaNoMapa | undefined {
  if (!ehObjeto(json)) return undefined;
  const { id, relatos, posicaoFila, criadoEm, numeroProtocolo } = json;
  const categoria = lerCategoria(json.categoria);
  const status = lerStatus(json.status);
  const posicao = lerPosicao(json.latitude, json.longitude);
  if (!ehId(id) || categoria === undefined || status === undefined || posicao === undefined) {
    return undefined;
  }
  if (!contagem(relatos) || !ehId(posicaoFila) || !instante(criadoEm)) return undefined;
  if (numeroProtocolo !== undefined && !textoNaoVazio(numeroProtocolo, MAX_PROTOCOLO)) {
    return undefined;
  }
  return {
    id,
    categoria,
    status,
    relatos,
    posicaoFila,
    posicao,
    criadoEm,
    ...(numeroProtocolo === undefined ? {} : { numeroProtocolo }),
  };
}

export function lerMapa(json: unknown): MapaDemandas | undefined {
  if (!ehObjeto(json) || typeof json.truncado !== "boolean") return undefined;
  const itens = lista(json.itens, LIMITE_MAPA, lerItemMapa);
  if (itens === undefined) return undefined;
  return { itens, truncado: json.truncado };
}

/** The answer must be the demanda that was asked for. */
export function lerDetalhe(idPedido: number): (json: unknown) => DemandaDetalhe | undefined {
  return (json) => {
    if (!ehObjeto(json)) return undefined;
    const resumo = lerResumo(json);
    const { versao, raioAgrupamentoMetros, totalOcorrencias } = json;
    const historico = lista(json.historico, MAX_EVENTOS, lerEvento);
    const transicoesPermitidas = lerTransicoes(json.transicoesPermitidas);
    const unioes = lista(json.unioes, MAX_UNIOES, lerUniao);
    if (resumo === undefined || resumo.id !== idPedido) return undefined;
    if (!contagem(versao) || !medida(raioAgrupamentoMetros)) return undefined;
    if (!contagem(totalOcorrencias)) return undefined;
    if (historico === undefined || transicoesPermitidas === undefined) return undefined;
    if (unioes === undefined) return undefined;
    // Optional: an older backend omits it; a present but bad pair is ignored (the map is extra).
    const posicao = lerPosicao(json.latitude, json.longitude);
    return {
      ...resumo,
      raioAgrupamentoMetros,
      historico,
      transicoesPermitidas,
      unioes,
      // The domain token is a string; a mutation converts it back to a JSON integer.
      versao: String(versao),
      totalOcorrencias,
      ...(posicao === undefined ? {} : { posicao }),
    };
  };
}

export function lerImagem(json: unknown): ImagemRef | undefined {
  if (!ehObjeto(json) || !ehId(json.id)) return undefined;
  return { id: String(json.id) };
}

function lerOcorrencia(json: unknown): Ocorrencia | undefined {
  if (!ehObjeto(json)) return undefined;
  const { id, criadoEm, descricao, precisaoGps, distanciaMetros, identificada } = json;
  const { origem, revisadaPor } = json;
  const imagens = lista(json.imagens, MAX_IMAGENS, lerImagem);
  if (!ehId(id) || !instante(criadoEm) || imagens === undefined) return undefined;
  if (typeof descricao !== "string" || descricao.length > MAX_DESCRICAO) return undefined;
  if (precisaoGps !== undefined && !medida(precisaoGps)) return undefined;
  if (!medida(distanciaMetros) || typeof identificada !== "boolean") return undefined;
  if (origem !== undefined && typeof origem !== "string") return undefined;
  if (revisadaPor !== undefined && !textoNaoVazio(revisadaPor, MAX_NOME)) return undefined;
  // An origin this panel does not know reads as "not said".
  const origemConhecida = ORIGENS.find((conhecida) => conhecida === origem);
  return {
    id,
    criadoEm,
    descricao,
    ...(precisaoGps === undefined ? {} : { precisaoGps }),
    distanciaMetros,
    identificada,
    ...(origemConhecida === undefined ? {} : { origem: origemConhecida }),
    ...(revisadaPor === undefined ? {} : { revisadaPor }),
    imagens,
  };
}

function lerOcorrencias(tamanho: number): (json: unknown) => PaginaOcorrencias | undefined {
  return (json) => {
    if (!ehObjeto(json)) return undefined;
    const itens = lista(json.itens, tamanho, lerOcorrencia);
    const { total } = json;
    if (itens === undefined || !contagem(total)) return undefined;
    return { itens, total };
  };
}

function lerIdDeResposta(json: unknown): { id: number } | undefined {
  if (!ehObjeto(json) || !ehId(json.id)) return undefined;
  return { id: json.id };
}

// --- adapter -----------------------------------------------------------------

function recusado<T>(campo: string): Promise<Resultado<T>> {
  return Promise.resolve(falhou({ tipo: "requisicaoInvalida", campos: [campo] }));
}

/** The first of `pagina`/`tamanho` the backend would refuse, so no request is spent on it. */
export function campoDePaginaInvalido(pagina: number, tamanho: number): string | undefined {
  if (!inteiro(pagina, 1)) return "pagina";
  if (!inteiro(tamanho, 1) || tamanho > MAX_TAMANHO_PAGINA) return "tamanho";
  return undefined;
}

export function criarLeituraHttp(cliente: ClienteBackend, token: TokenSessao): LeituraDoPainel {
  return {
    // The backend has no address or neighbourhood data (B9): no `bairro` is ever sent.
    suportaBairro: false,

    contadores() {
      return cliente.requisitar({
        metodo: "GET",
        caminho: ROTA_CONTADORES,
        rotaLog: ROTA_CONTADORES,
        token,
        ler: lerContadores,
      });
    },

    categorias() {
      return cliente.requisitar({
        metodo: "GET",
        caminho: ROTA_CATEGORIAS,
        rotaLog: ROTA_CATEGORIAS,
        token,
        ler: (json): readonly Categoria[] | undefined => lista(json, MAX_CATEGORIAS, lerCategoria),
      });
    },

    fila(filtro) {
      const { pagina, tamanho } = filtro;
      const invalido = campoDePaginaInvalido(pagina, tamanho);
      if (invalido !== undefined) return recusado(invalido);
      if ((pagina - 1) * tamanho > MAX_DESLOCAMENTO_FILA) return recusado("pagina");
      return cliente.requisitar({
        metodo: "GET",
        caminho: ROTA_DEMANDAS,
        rotaLog: ROTA_DEMANDAS,
        // Only documented parameters; `URLSearchParams` in the client encodes the values.
        consulta: {
          aba: filtro.aba,
          status: filtro.status,
          categoriaId: filtro.categoriaId,
          q: filtro.q === undefined ? undefined : limparTextoDeBusca(filtro.q),
          pagina,
          tamanho,
        },
        token,
        ler: lerFila(tamanho),
      });
    },

    demandaPorCodigo(codigo) {
      if (codigo.trim() === "" || codigo.length > MAX_CODIGO) return recusado("codigo");
      // The code is a read capability: it travels only in the body.
      return cliente.requisitar({
        metodo: "POST",
        caminho: ROTA_POR_CODIGO,
        rotaLog: ROTA_POR_CODIGO,
        corpo: { codigo },
        token,
        ler: lerIdDeResposta,
      });
    },

    demanda(id) {
      if (!ehId(id)) return recusado("id");
      return cliente.requisitar({
        metodo: "GET",
        caminho: `${ROTA_DEMANDAS}/${id}`,
        rotaLog: ROTA_DEMANDA_LOG,
        token,
        ler: lerDetalhe(id),
      });
    },

    ocorrencias(demandaId, { pagina, tamanho }) {
      if (!ehId(demandaId)) return recusado("id");
      // The backend allows `tamanho` up to 100, the most the detail page asks for
      // (README requirement 9), so one request is always enough.
      const invalido = campoDePaginaInvalido(pagina, tamanho);
      if (invalido !== undefined) return recusado(invalido);
      return cliente.requisitar({
        metodo: "GET",
        caminho: `${ROTA_DEMANDAS}/${demandaId}/ocorrencias`,
        rotaLog: ROTA_OCORRENCIAS_LOG,
        consulta: { pagina, tamanho },
        limiteCorpoBytes: LIMITE_CORPO_OCORRENCIAS_BYTES,
        token,
        ler: lerOcorrencias(tamanho),
      });
    },

    mapa() {
      return cliente.requisitar({
        metodo: "GET",
        caminho: ROTA_MAPA,
        rotaLog: ROTA_MAPA,
        consulta: { limite: LIMITE_MAPA },
        limiteCorpoBytes: LIMITE_CORPO_MAPA_BYTES,
        token,
        ler: lerMapa,
      });
    },
  };
}
