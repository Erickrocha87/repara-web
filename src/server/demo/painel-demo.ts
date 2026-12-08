import "server-only";

import { randomUUID } from "node:crypto";

import { falhou, ok, type Resultado } from "@/server/api/falhas";
import {
  MAX_DESLOCAMENTO_REVISOES,
  MAX_RODADA,
  STATUS_ABERTOS,
  STATUS_ENCERRADOS,
  type AlterarSituacao,
  type Aba,
  type CandidataRevisao,
  type CandidataUniao,
  type Categoria,
  type CorrigirCategoria,
  type DecisaoRevisao,
  type DemandaDetalhe,
  type DemandaNoMapa,
  type DemandaResumo,
  type EventoHistorico,
  type FiltroFila,
  type ImagemRef,
  type ItemFilaRevisao,
  type ItemRevisao,
  type Ocorrencia,
  type OrigemOcorrencia,
  type PaginacaoOcorrencias,
  type PaginacaoRevisoes,
  type PapelAutorizavel,
  type Posicao,
  type ResultadoCategoria,
  type ResultadoRevisao,
  type SepararOcorrencia,
  type StatusDemanda,
  type TokenSessao,
  type UniaoDemanda,
  type UnirDemandas,
} from "@/server/painel/dominio";
import type {
  AutenticacaoGestor,
  PerfilGestor,
  Painel,
  PainelRepositorio,
} from "@/server/painel/portas";

import {
  CATEGORIAS_DEMO,
  FOTO_DEMO_PNG_BASE64,
  NOME_GESTOR_DEMO,
  criarSementeDemo,
  type CandidataSemente,
} from "./fixtures";
import { criarAdministracaoDemo } from "./servidores-demo";

/**
 * In-memory demo implementation of the panel ports (spec AC-2, W3). It only
 * exists for the `demo` mode, which is refused in production. State lives in
 * the instance, so each `criarPainelDemo` call starts from the same fixtures.
 * It is single-process and NOT persistent: a restart (or another server
 * instance) starts again from the fixtures and drops every session.
 *
 * Seed dates are stored as offsets from the start (UTC) of the CURRENT day, not
 * from the moment the process started, so "days open" stays stable on a
 * long-running process. Dates written by a mutation are absolute.
 */

const DURACAO_SESSAO_MS = 8 * 60 * 60 * 1000;
const MS_DIA = 24 * 60 * 60 * 1000;
const MS_HORA = 60 * 60 * 1000;
const MAX_PROTOCOLO = 50;
const MAX_MOTIVO = 500;
/** Bounds of the raw text (UTF-16 units), applied before any trim or normalization. */
const MAX_BRUTO_PROTOCOLO = 300;
const MAX_BRUTO_MOTIVO = 4000;
const MAX_TAMANHO_PAGINA = 100;
const MAX_IMAGENS_CANDIDATA = 6;
const MAX_CANDIDATAS_UNIAO = 20;

// Source: backend contract, "change the status" (`docs/API_CONTRACT.md`, "Status rules").
// Leaving a closed status is a reopening.
const TRANSICOES: Readonly<Record<StatusDemanda, readonly StatusDemanda[]>> = {
  ABERTA: ["EM_ANDAMENTO", "RESOLVIDA", "REJEITADA"],
  EM_ANDAMENTO: ["RESOLVIDA", "REJEITADA"],
  RESOLVIDA: ["ABERTA", "EM_ANDAMENTO"],
  REJEITADA: ["ABERTA", "EM_ANDAMENTO"],
};

// Characters refused in a reopening reason and in a protocol (same source).
const CARACTERE_RECUSADO = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Co}\p{Cn}\p{Cs}]/u;
const MARCAS_EM_EXCESSO = /\p{M}{4,}/u;
/** Invisible or blank fillers refused in a protocol only ("Canonical protocol form"). */
const PREENCHIMENTO_INVISIVEL =
  /\u034F|[\u115F\u1160\u17B4\u17B5\u2800\u3164\uFFA0\u{16FE4}\u{1D159}\u{E0000}-\u{E0FFF}]|[\u180B-\u180F]|[\uFE00-\uFE0F]/u;

/** `texto` when it has 1 to `maximo` code points and only accepted characters. */
function textoAceito(texto: string, maximo: number): string | undefined {
  const pontos = Array.from(texto).length;
  return pontos >= 1 &&
    pontos <= maximo &&
    !CARACTERE_RECUSADO.test(texto) &&
    !MARCAS_EM_EXCESSO.test(texto)
    ? texto
    : undefined;
}

const motivoCanonico = (bruto: string): string | undefined =>
  bruto.length > MAX_BRUTO_MOTIVO
    ? undefined
    : textoAceito(bruto.normalize("NFC").trim(), MAX_MOTIVO);

/** NFKC, every space as one ordinary space, collapsed and trimmed. */
function protocoloCanonico(bruto: string): string | undefined {
  if (bruto.length > MAX_BRUTO_PROTOCOLO) return undefined;
  const texto = bruto
    .normalize("NFKC")
    .replace(/\p{Zs}+/gu, " ")
    .trim();
  return PREENCHIMENTO_INVISIVEL.test(texto) ? undefined : textoAceito(texto, MAX_PROTOCOLO);
}

const mesmoProtocolo = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

/** A seed offset from the start of the current day, or a fixed instant. */
type Momento = { fixo: Date } | { atrasMs: number };

type EventoEstado = {
  status: StatusDemanda;
  statusAnterior?: StatusDemanda;
  em: Momento;
  gestorNome?: string;
  motivo?: string;
};

type DemandaEstado = {
  id: number;
  categoriaId: number;
  status: StatusDemanda;
  criadoEm: Momento;
  encerradoEm?: Momento;
  numeroProtocolo?: string;
  endereco?: string;
  bairro?: string;
  raioMetros: number;
  versao: number;
  historico: EventoEstado[];
  /** Set when a union absorbed this demanda: it is no longer listed nor found. */
  unida?: Uniao;
};

type Uniao = { destinoId: number; em: Momento; gestorNome: string };

type OcorrenciaEstado = {
  id: number;
  demandaId: number | null;
  categoriaId: number;
  criadoEm: Momento;
  descricao: string;
  precisaoGps?: number;
  distanciaMetros: number;
  identificada: boolean;
  origem: OrigemOcorrencia;
  revisadaPor?: string;
  imagens: ImagemRef[];
  codigoRastreio: string;
  endereco?: string;
  /** Matching round of the review. */
  rodada: number;
};

export type OpcoesDemo = {
  agora?: () => Date;
  /**
   * Role of the demo manager. `ADMINISTRADOR` by default, so the staff administration page
   * (PW5) can be exercised in demo mode; the role gate itself is tested with `SERVIDOR_PUBLICO`.
   */
  papel?: PapelAutorizavel;
};

function paginaValida(pagina: number, tamanho: number): boolean {
  return (
    Number.isInteger(pagina) &&
    pagina >= 1 &&
    Number.isInteger(tamanho) &&
    tamanho >= 1 &&
    tamanho <= MAX_TAMANHO_PAGINA
  );
}

function codigoDeBusca(q: string): string {
  return q
    .trim()
    .toUpperCase()
    .replace(/^RPR[- ]/, "")
    .replace(/[-\s]/g, "");
}

/** Fictional demo area (map center); not a real place of any demanda. */
const CENTRO_DEMO = { latitude: -30.0346, longitude: -51.2177 };
const GRADE_DEMO = 0.0005;

/**
 * Deterministic fictional position of a demo demanda, snapped to the same grid as the backend, so
 * the map has something to show. A new demanda (split, review) gets one too.
 */
export function posicaoDemo(id: number): Posicao {
  const angulo = id * 2.399963; // golden angle: spreads the points
  const raio = 0.004 + (id % 7) * 0.0025;
  const ajustar = (v: number) => Math.round(v / GRADE_DEMO) * GRADE_DEMO;
  return {
    latitude: Number(ajustar(CENTRO_DEMO.latitude + Math.sin(angulo) * raio).toFixed(4)),
    longitude: Number(ajustar(CENTRO_DEMO.longitude + Math.cos(angulo) * raio * 1.2).toFixed(4)),
  };
}

export function criarPainelDemo(opcoes: OpcoesDemo = {}): Painel {
  const agora = opcoes.agora ?? (() => new Date());
  const papelDemo: PapelAutorizavel = opcoes.papel ?? "ADMINISTRADOR";
  const semente = criarSementeDemo();
  const sessoes = new Map<TokenSessao, number>();

  const demandas = new Map<number, DemandaEstado>();
  const ocorrencias = new Map<number, OcorrenciaEstado>();
  const candidatasRevisao = new Map<number, CandidataSemente[]>();
  let proximaDemanda = 1;

  const inicioDoDia = (): number => {
    const d = agora();
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  };
  const quando = (m: Momento): Date =>
    "fixo" in m ? m.fixo : new Date(inicioDoDia() - m.atrasMs);
  const instante = (m: Momento): string => quando(m).toISOString();

  for (const s of semente.demandas) {
    const criadoEm: Momento = { atrasMs: s.diasAtras * MS_DIA };
    const encerradoEm: Momento | undefined =
      s.encerradaHaDias === undefined ? undefined : { atrasMs: s.encerradaHaDias * MS_DIA };
    const historico: EventoEstado[] = [{ status: "ABERTA", em: criadoEm }];
    if (s.status !== "ABERTA") {
      historico.push({
        status: s.status,
        em: encerradoEm ?? { atrasMs: Math.max(0, s.diasAtras - 1) * MS_DIA },
        gestorNome: NOME_GESTOR_DEMO,
      });
    }
    demandas.set(s.id, {
      id: s.id,
      categoriaId: s.categoriaId,
      status: s.status,
      criadoEm,
      ...(encerradoEm === undefined ? {} : { encerradoEm }),
      ...(s.numeroProtocolo === undefined ? {} : { numeroProtocolo: s.numeroProtocolo }),
      ...(s.endereco === undefined ? {} : { endereco: s.endereco }),
      ...(s.bairro === undefined ? {} : { bairro: s.bairro }),
      raioMetros: s.raioMetros,
      versao: 1,
      historico,
    });
    proximaDemanda = Math.max(proximaDemanda, s.id + 1);
  }

  for (const s of semente.ocorrencias) {
    ocorrencias.set(s.id, {
      id: s.id,
      demandaId: s.demandaId,
      categoriaId: s.categoriaId,
      criadoEm: { atrasMs: s.horasAtras * MS_HORA },
      descricao: s.descricao,
      ...(s.precisaoGps === undefined ? {} : { precisaoGps: s.precisaoGps }),
      distanciaMetros: s.distanciaMetros,
      identificada: s.identificada,
      origem: s.origem,
      ...(s.revisadaPor === undefined ? {} : { revisadaPor: s.revisadaPor }),
      imagens: Array.from({ length: s.fotos }, (_, i) => ({ id: `${s.id}-${i + 1}` })),
      codigoRastreio: s.codigoRastreio,
      ...(s.endereco === undefined ? {} : { endereco: s.endereco }),
      rodada: 1,
    });
  }
  for (const [id, lista] of Object.entries(semente.candidatas)) {
    candidatasRevisao.set(Number(id), lista);
  }

  // --- helpers over the state ---------------------------------------------

  const categoriaPorId = (id: number): Categoria | undefined =>
    CATEGORIAS_DEMO.find((c) => c.id === id);

  const ocorrenciasDe = (demandaId: number): OcorrenciaEstado[] =>
    [...ocorrencias.values()].filter((o) => o.demandaId === demandaId);

  function resumo(d: DemandaEstado): DemandaResumo | undefined {
    const categoria = categoriaPorId(d.categoriaId);
    if (categoria === undefined) return undefined;
    return {
      id: d.id,
      categoria,
      status: d.status,
      relatos: ocorrenciasDe(d.id).length,
      criadoEm: instante(d.criadoEm),
      ...(d.encerradoEm === undefined ? {} : { encerradoEm: instante(d.encerradoEm) }),
      ...(d.numeroProtocolo === undefined ? {} : { numeroProtocolo: d.numeroProtocolo }),
      ...(d.endereco === undefined ? {} : { endereco: d.endereco }),
      ...(d.bairro === undefined ? {} : { bairro: d.bairro }),
    };
  }

  function detalhe(d: DemandaEstado): DemandaDetalhe | undefined {
    const base = resumo(d);
    if (base === undefined) return undefined;
    return {
      ...base,
      raioAgrupamentoMetros: d.raioMetros,
      historico: d.historico.map(
        (e): EventoHistorico => ({
          status: e.status,
          ...(e.statusAnterior === undefined ? {} : { statusAnterior: e.statusAnterior }),
          em: instante(e.em),
          ...(e.gestorNome === undefined ? {} : { gestorNome: e.gestorNome }),
          ...(e.motivo === undefined ? {} : { motivo: e.motivo }),
        }),
      ),
      transicoesPermitidas: TRANSICOES[d.status],
      unioes: unioesDe(d.id),
      versao: String(d.versao),
      totalOcorrencias: base.relatos,
      posicao: posicaoDemo(d.id),
    };
  }

  /** Direct absorptions only (A-13), oldest first, then by the absorbed id. */
  function unioesDe(destinoId: number): UniaoDemanda[] {
    const lista: UniaoDemanda[] = [];
    for (const d of demandas.values()) {
      if (d.unida?.destinoId !== destinoId) continue;
      lista.push({
        demandaId: d.id,
        ...(d.numeroProtocolo === undefined ? {} : { numeroProtocolo: d.numeroProtocolo }),
        em: instante(d.unida.em),
        gestorNome: d.unida.gestorNome,
      });
    }
    return lista.sort((a, b) => a.em.localeCompare(b.em) || a.demandaId - b.demandaId);
  }

  const demandaVisivel = (id: number): DemandaEstado | undefined => {
    const d = demandas.get(id);
    return d === undefined || d.unida !== undefined ? undefined : d;
  };

  const encerrada = (d: DemandaEstado): boolean => STATUS_ENCERRADOS.includes(d.status);

  function dominioOcorrencia(o: OcorrenciaEstado): Ocorrencia {
    return {
      id: o.id,
      criadoEm: instante(o.criadoEm),
      descricao: o.descricao,
      ...(o.precisaoGps === undefined ? {} : { precisaoGps: o.precisaoGps }),
      distanciaMetros: o.distanciaMetros,
      identificada: o.identificada,
      origem: o.origem,
      ...(o.revisadaPor === undefined ? {} : { revisadaPor: o.revisadaPor }),
      imagens: o.imagens.map((i) => ({ ...i })),
    };
  }

  /** `autor` is absent when the system (matching) creates it. */
  function criarDemanda(
    o: OcorrenciaEstado,
    raioMetros: number,
    autor: { gestorNome?: string } = { gestorNome: NOME_GESTOR_DEMO },
  ): DemandaEstado {
    const em: Momento = { fixo: agora() };
    const nova: DemandaEstado = {
      id: proximaDemanda++,
      categoriaId: o.categoriaId,
      status: "ABERTA",
      criadoEm: em,
      ...(o.endereco === undefined ? {} : { endereco: o.endereco }),
      raioMetros,
      versao: 1,
      historico: [{ status: "ABERTA", em, ...autor }],
    };
    demandas.set(nova.id, nova);
    return nova;
  }

  const maisRecentesPrimeiro = (a: OcorrenciaEstado, b: OcorrenciaEstado): number =>
    quando(b.criadoEm).getTime() - quando(a.criadoEm).getTime() || b.id - a.id;

  function itemRevisao(o: OcorrenciaEstado): ItemRevisao | undefined {
    const categoria = categoriaPorId(o.categoriaId);
    if (categoria === undefined) return undefined;
    const candidatas: CandidataRevisao[] = [];
    for (const c of candidatasRevisao.get(o.id) ?? []) {
      const d = demandaVisivel(c.demandaId);
      // Only visible demandas of the occurrence's current category are candidates (A-10).
      if (d === undefined || d.categoriaId !== o.categoriaId) continue;
      const r = resumo(d);
      if (r === undefined) continue;
      // The original report, as the backend: the oldest occurrence (ties by id).
      const original = ocorrenciasDe(c.demandaId).sort(maisRecentesPrimeiro).at(-1);
      candidatas.push({
        demanda: r,
        ...(c.scoreLocalizacao === undefined ? {} : { scoreLocalizacao: c.scoreLocalizacao }),
        ...(c.scoreImagem === undefined ? {} : { scoreImagem: c.scoreImagem }),
        ...(c.scoreDescricao === undefined ? {} : { scoreDescricao: c.scoreDescricao }),
        scoreFinal: c.scoreFinal,
        distanciaMetros: c.distanciaMetros,
        raioMetros: c.raioMetros,
        imagens: ocorrenciasDe(c.demandaId)
          .sort(maisRecentesPrimeiro)
          .flatMap((x) => x.imagens)
          .slice(0, MAX_IMAGENS_CANDIDATA)
          .map((i) => ({ ...i })),
        ...(original === undefined ? {} : { descricao: original.descricao }),
      });
    }
    candidatas.sort((a, b) => b.scoreFinal - a.scoreFinal || a.demanda.id - b.demanda.id);
    return {
      ocorrencia: {
        id: o.id,
        codigoRastreio: o.codigoRastreio,
        categoria,
        criadoEm: instante(o.criadoEm),
        descricao: o.descricao,
        ...(o.precisaoGps === undefined ? {} : { precisaoGps: o.precisaoGps }),
        identificada: o.identificada,
        imagens: o.imagens.map((i) => ({ ...i })),
        ...(o.endereco === undefined ? {} : { endereco: o.endereco }),
      },
      rodada: o.rodada,
      candidatas,
    };
  }

  const emRevisao = (): OcorrenciaEstado[] =>
    [...ocorrencias.values()]
      .filter((o) => o.demandaId === null)
      .sort((a, b) => quando(a.criadoEm).getTime() - quando(b.criadoEm).getTime() || a.id - b.id);

  const contaAba = (aba: Aba): number =>
    [...demandas.values()].filter(
      (d) => d.unida === undefined && (aba === "abertas" ? !encerrada(d) : encerrada(d)),
    ).length;

  // --- authentication ------------------------------------------------------

  const autenticacao: AutenticacaoGestor = {
    // Demo: any e-mail with an "@" and a non-empty password signs in as the fictional manager.
    async entrarComSenha(pedido) {
      if (!pedido.email.includes("@") || pedido.senha === "") {
        return falhou({ tipo: "credenciaisInvalidas" });
      }
      const token = `demo-${randomUUID()}`;
      const expira = agora().getTime() + DURACAO_SESSAO_MS;
      sessoes.set(token, expira);
      return ok({
        token,
        expiraEm: new Date(expira).toISOString(),
        gestor: { nome: NOME_GESTOR_DEMO, papel: papelDemo },
      });
    },
    // Demo: the demo administration hands out a fixed fake link (`servidores-demo.ts`); any token
    // of the right shape is a valid invitation, and accepting signs in as the fictional manager.
    async consultarConvite(pedido) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(pedido.token)) return falhou({ tipo: "conviteInvalido" });
      return ok({ tipo: "CONVITE", papel: "SERVIDOR_PUBLICO", emailMascarado: "se***@exemplo.test" });
    },
    async aceitarConvite(pedido) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(pedido.token)) return falhou({ tipo: "conviteInvalido" });
      if (pedido.senha.length < 12) return falhou({ tipo: "requisicaoInvalida", campos: ["senha"] });
      const token = `demo-${randomUUID()}`;
      const expira = agora().getTime() + DURACAO_SESSAO_MS;
      sessoes.set(token, expira);
      return ok({
        token,
        expiraEm: new Date(expira).toISOString(),
        gestor: { nome: NOME_GESTOR_DEMO, papel: papelDemo },
      });
    },
    async encerrar(token) {
      if (!sessaoValida(token)) return falhou({ tipo: "naoAutenticado" });
      sessoes.delete(token);
      return ok(undefined);
    },
    async gestorAtual(token) {
      if (!sessaoValida(token)) return falhou({ tipo: "naoAutenticado" });
      return ok({ nome: NOME_GESTOR_DEMO, papel: papelDemo });
    },
  };

  function sessaoValida(token: TokenSessao): boolean {
    const expira = sessoes.get(token);
    if (expira === undefined) return false;
    if (agora().getTime() >= expira) {
      sessoes.delete(token);
      return false;
    }
    return true;
  }

  // --- repository ----------------------------------------------------------

  function repositorioPara(token: TokenSessao): PainelRepositorio {
    /** Runs `fn` only for a live session. */
    async function com<T>(fn: () => Resultado<T>): Promise<Resultado<T>> {
      if (!sessaoValida(token)) return falhou({ tipo: "naoAutenticado" });
      return fn();
    }
    const invalido = <T>(...campos: string[]): Resultado<T> =>
      falhou({ tipo: "requisicaoInvalida", campos });
    const naoEncontrado = <T>(): Resultado<T> => falhou({ tipo: "naoEncontrado" });
    const conflito = <T>(): Resultado<T> => falhou({ tipo: "conflito" });

    /**
     * The occurrence a split or category change is about, with the demanda it is in; `undefined`
     * for an unknown occurrence and for one without a demanda.
     */
    function ocorrenciaComDemanda(
      ocorrenciaId: number,
    ): { o: OcorrenciaEstado; demandaId: number } | undefined {
      const o = ocorrencias.get(ocorrenciaId);
      return o === undefined || o.demandaId === null ? undefined : { o, demandaId: o.demandaId };
    }

    return {
      suportaBairro: true,

      contadores: () =>
        com(() =>
          ok({ demandasNaoEncerradas: contaAba("abertas"), revisoes: emRevisao().length }),
        ),

      categorias: () => com(() => ok(CATEGORIAS_DEMO.map((c) => ({ ...c })))),

      fila: (filtro: FiltroFila) =>
        com(() => {
          if (!paginaValida(filtro.pagina, filtro.tamanho)) return invalido("pagina");
          const statusDaAba = filtro.aba === "abertas" ? STATUS_ABERTOS : STATUS_ENCERRADOS;
          if (filtro.status !== undefined && !statusDaAba.includes(filtro.status)) {
            return invalido("status");
          }
          const q = filtro.q?.trim() ?? "";
          const codigo = codigoDeBusca(q);
          const textoQ = q.toLowerCase();

          const itens = [...demandas.values()]
            .filter((d) => d.unida === undefined && statusDaAba.includes(d.status))
            .filter((d) => filtro.status === undefined || d.status === filtro.status)
            .filter((d) => filtro.categoriaId === undefined || d.categoriaId === filtro.categoriaId)
            .filter((d) => filtro.bairro === undefined || d.bairro === filtro.bairro)
            .filter(
              (d) =>
                q === "" ||
                (d.numeroProtocolo?.toLowerCase().includes(textoQ) ?? false) ||
                (d.endereco?.toLowerCase().includes(textoQ) ?? false) ||
                ocorrenciasDe(d.id).some((o) => o.codigoRastreio === codigo),
            );

          const ordenadas =
            filtro.aba === "abertas"
              ? itens.sort(
                  (a, b) =>
                    ocorrenciasDe(b.id).length - ocorrenciasDe(a.id).length ||
                    quando(a.criadoEm).getTime() - quando(b.criadoEm).getTime() ||
                    a.id - b.id,
                )
              : itens.sort(
                  (a, b) =>
                    (b.encerradoEm === undefined ? 0 : quando(b.encerradoEm).getTime()) -
                      (a.encerradoEm === undefined ? 0 : quando(a.encerradoEm).getTime()) ||
                    a.id - b.id,
                );

          const inicioPagina = (filtro.pagina - 1) * filtro.tamanho;
          const pagina: DemandaResumo[] = [];
          for (const d of ordenadas.slice(inicioPagina, inicioPagina + filtro.tamanho)) {
            const r = resumo(d);
            if (r !== undefined) pagina.push(r);
          }
          return ok({
            itens: pagina,
            total: ordenadas.length,
            totaisPorAba: { abertas: contaAba("abertas"), encerradas: contaAba("encerradas") },
          });
        }),

      demandaPorCodigo: (codigo) =>
        com(() => {
          const alvo = codigoDeBusca(codigo);
          for (const o of ocorrencias.values()) {
            if (o.codigoRastreio === alvo && o.demandaId !== null) {
              const d = demandaVisivel(o.demandaId);
              if (d !== undefined) return ok({ id: d.id });
            }
          }
          return naoEncontrado();
        }),

      demanda: (id) =>
        com(() => {
          const d = demandaVisivel(id);
          const det = d === undefined ? undefined : detalhe(d);
          return det === undefined ? naoEncontrado() : ok(det);
        }),

      mapa: () =>
        com(() => {
          const abertas = [...demandas.values()]
            .filter((d) => d.unida === undefined && STATUS_ABERTOS.includes(d.status))
            .sort(
              (a, b) =>
                ocorrenciasDe(b.id).length - ocorrenciasDe(a.id).length ||
                quando(a.criadoEm).getTime() - quando(b.criadoEm).getTime() ||
                a.id - b.id,
            );
          const itens: DemandaNoMapa[] = [];
          abertas.forEach((d, indice) => {
            const r = resumo(d);
            if (r === undefined) return;
            itens.push({
              id: r.id,
              categoria: r.categoria,
              status: r.status,
              relatos: r.relatos,
              posicaoFila: indice + 1,
              posicao: posicaoDemo(d.id),
              criadoEm: r.criadoEm,
              ...(r.numeroProtocolo === undefined ? {} : { numeroProtocolo: r.numeroProtocolo }),
            });
          });
          return ok({ itens, truncado: false });
        }),

      ocorrencias: (demandaId: number, pag: PaginacaoOcorrencias) =>
        com(() => {
          if (demandaVisivel(demandaId) === undefined) return naoEncontrado();
          if (!paginaValida(pag.pagina, pag.tamanho)) return invalido("pagina");
          const todas = ocorrenciasDe(demandaId).sort(maisRecentesPrimeiro);
          const de = (pag.pagina - 1) * pag.tamanho;
          return ok({
            itens: todas.slice(de, de + pag.tamanho).map(dominioOcorrencia),
            total: todas.length,
          });
        }),

      foto: (imagemId) =>
        com(() => {
          const existe = [...ocorrencias.values()].some((o) =>
            o.imagens.some((i) => i.id === imagemId),
          );
          if (!existe) return naoEncontrado();
          return ok({
            bytes: new Uint8Array(Buffer.from(FOTO_DEMO_PNG_BASE64, "base64")),
            contentType: "image/png" as const,
          });
        }),

      alterarSituacao: (pedido: AlterarSituacao) =>
        com(() => {
          // Same order of refusals as the backend: field format, demanda, version,
          // transition, reason, protocol.
          const protocolo =
            pedido.numeroProtocolo === undefined
              ? undefined
              : protocoloCanonico(pedido.numeroProtocolo);
          if (pedido.numeroProtocolo !== undefined && protocolo === undefined) {
            return invalido("numeroProtocolo");
          }
          const motivo = pedido.motivo === undefined ? undefined : motivoCanonico(pedido.motivo);
          if (pedido.motivo !== undefined && motivo === undefined) return invalido("motivo");

          const d = demandaVisivel(pedido.demandaId);
          if (d === undefined) return naoEncontrado();
          if (pedido.versao !== String(d.versao)) return conflito();
          if (!TRANSICOES[d.status].includes(pedido.status)) {
            return falhou({ tipo: "requisicaoInvalida", campos: [], causa: "transicaoInvalida" });
          }
          // Required when reopening, forbidden otherwise.
          if (encerrada(d) !== (motivo !== undefined)) return invalido("motivo");
          // A defined protocol is immutable: the same value is ignored.
          const atual = d.numeroProtocolo;
          if (atual !== undefined && protocolo !== undefined && !mesmoProtocolo(atual, protocolo)) {
            return falhou({ tipo: "conflito", causa: "protocoloDefinido" });
          }
          const novo = atual === undefined ? protocolo : undefined;
          if (pedido.status === "EM_ANDAMENTO" && atual === undefined && novo === undefined) {
            return invalido("numeroProtocolo");
          }
          // Unique across every demanda, absorbed ones included.
          if (
            novo !== undefined &&
            [...demandas.values()].some(
              (x) => x.numeroProtocolo !== undefined && mesmoProtocolo(x.numeroProtocolo, novo),
            )
          ) {
            return falhou({ tipo: "conflito", causa: "protocoloEmUso" });
          }

          const em: Momento = { fixo: agora() };
          const statusAnterior = d.status;
          d.status = pedido.status;
          if (novo !== undefined) d.numeroProtocolo = novo;
          if (encerrada(d)) d.encerradoEm = em;
          else delete d.encerradoEm;
          d.historico.push({
            status: pedido.status,
            statusAnterior,
            em,
            gestorNome: NOME_GESTOR_DEMO,
            ...(motivo === undefined ? {} : { motivo }),
          });
          d.versao += 1;
          const det = detalhe(d);
          return det === undefined ? naoEncontrado() : ok(det);
        }),

      candidatasUniao: (demandaId, q) =>
        com(() => {
          const atual = demandaVisivel(demandaId);
          if (atual === undefined) return naoEncontrado();
          const texto = q?.trim().toLowerCase() ?? "";
          const lista: CandidataUniao[] = [];
          for (const d of demandas.values()) {
            if (d.unida !== undefined || d.id === atual.id || encerrada(d)) continue;
            if (d.categoriaId !== atual.categoriaId) continue;
            if (
              texto !== "" &&
              !(d.numeroProtocolo?.toLowerCase().includes(texto) ?? false) &&
              !(d.endereco?.toLowerCase().includes(texto) ?? false) &&
              String(d.id) !== texto
            ) {
              continue;
            }
            const r = resumo(d);
            if (r === undefined) continue;
            lista.push({
              demanda: r,
              versao: String(d.versao),
              distanciaMetros: 20 + Math.abs(d.id - atual.id) * 37,
            });
          }
          return ok(
            lista
              .sort(
                (a, b) => a.distanciaMetros - b.distanciaMetros || a.demanda.id - b.demanda.id,
              )
              .slice(0, MAX_CANDIDATAS_UNIAO),
          );
        }),

      unir: (pedido: UnirDemandas) =>
        com(() => {
          // Same order of refusals as the backend; nothing is written on any of them.
          if (pedido.origemId === pedido.demandaId) return invalido("origemId");
          const destino = demandaVisivel(pedido.demandaId);
          const origem = demandaVisivel(pedido.origemId);
          if (destino === undefined || origem === undefined) return naoEncontrado();
          if (destino.categoriaId !== origem.categoriaId) return invalido("origemId");
          if (encerrada(destino) || encerrada(origem)) {
            return falhou({ tipo: "conflito", causa: "demandaEncerrada" });
          }
          if (
            pedido.versao !== String(destino.versao) ||
            pedido.versaoOrigem !== String(origem.versao)
          ) {
            return conflito();
          }
          for (const o of ocorrenciasDe(origem.id)) {
            o.demandaId = destino.id;
            o.origem = "MANUAL";
            delete o.revisadaPor;
          }
          origem.unida = {
            destinoId: destino.id,
            em: { fixo: agora() },
            gestorNome: NOME_GESTOR_DEMO,
          };
          origem.versao += 1;
          destino.versao += 1;
          const det = detalhe(destino);
          return det === undefined ? naoEncontrado() : ok(det);
        }),

      separar: (pedido: SepararOcorrencia) =>
        com(() => {
          // Same order of refusals as the backend; nothing is written on any of them.
          const achada = ocorrenciaComDemanda(pedido.ocorrenciaId);
          if (achada === undefined) return naoEncontrado();
          if (achada.demandaId !== pedido.demandaId) return conflito();
          const d = demandaVisivel(achada.demandaId);
          if (d === undefined) return conflito(); // merged
          if (pedido.versao !== String(d.versao)) return conflito();
          if (encerrada(d)) return falhou({ tipo: "conflito", causa: "demandaEncerrada" });
          if (ocorrenciasDe(d.id).length < 2) {
            return falhou({ tipo: "conflito", causa: "ocorrenciaUnica" });
          }
          const { o } = achada;
          const nova = criarDemanda(o, d.raioMetros);
          o.demandaId = nova.id;
          o.origem = "MANUAL";
          delete o.revisadaPor;
          d.versao += 1;
          return ok({ demandaNovaId: nova.id });
        }),

      corrigirCategoria: (pedido: CorrigirCategoria) =>
        com((): Resultado<ResultadoCategoria> => {
          // Same order of refusals as the backend; nothing is written on any of them.
          const { categoriaId } = pedido;
          const achada = ocorrenciaComDemanda(pedido.ocorrenciaId);
          if (achada === undefined) return naoEncontrado();
          if (achada.demandaId !== pedido.demandaId) return conflito();
          if (categoriaPorId(categoriaId) === undefined) return invalido("categoriaId");
          const d = demandaVisivel(achada.demandaId);
          if (d === undefined) return conflito(); // merged
          if (pedido.versao !== String(d.versao)) return conflito();
          const { o } = achada;
          if (categoriaId === o.categoriaId) return invalido("categoriaId");
          if (encerrada(d)) return falhou({ tipo: "conflito", causa: "demandaEncerrada" });
          const unica = ocorrenciasDe(d.id).length === 1;
          o.categoriaId = categoriaId;
          d.versao += 1;
          if (unica) {
            // The whole demanda takes the category; the link and its origin stay.
            d.categoriaId = categoriaId;
            return ok({ reavaliacao: false, demandaId: d.id });
          }
          // DEMO ASSUMPTION: the demo has no matching, so the occurrence is linked again at once,
          // to the first open demanda of the new category or to a new one. A system link: no
          // manager is its author and no other `versao` moves.
          const alvo =
            [...demandas.values()].find(
              (x) => x.unida === undefined && !encerrada(x) && x.categoriaId === categoriaId,
            ) ?? criarDemanda(o, d.raioMetros, {});
          o.demandaId = alvo.id;
          o.origem = "AUTOMATICA";
          delete o.revisadaPor;
          return ok({ reavaliacao: true });
        }),

      revisoes: ({ pagina, tamanho }: PaginacaoRevisoes) =>
        com(() => {
          if (!Number.isInteger(pagina) || pagina < 1) return invalido("pagina");
          if (!Number.isInteger(tamanho) || tamanho < 1 || tamanho > MAX_TAMANHO_PAGINA) {
            return invalido("tamanho");
          }
          const de = (pagina - 1) * tamanho;
          if (de > MAX_DESLOCAMENTO_REVISOES) return invalido("pagina");
          const itens: ItemFilaRevisao[] = [];
          for (const o of emRevisao()) {
            const item = itemRevisao(o);
            if (item === undefined) continue;
            itens.push({
              ocorrenciaId: o.id,
              categoria: item.ocorrencia.categoria,
              criadoEm: item.ocorrencia.criadoEm,
              candidatas: item.candidatas.length,
            });
          }
          return ok({ itens: itens.slice(de, de + tamanho), total: itens.length });
        }),

      revisao: (ocorrenciaId) =>
        com(() => {
          const o = ocorrencias.get(ocorrenciaId);
          if (o === undefined || o.demandaId !== null) return naoEncontrado();
          const item = itemRevisao(o);
          return item === undefined ? naoEncontrado() : ok(item);
        }),

      decidirRevisao: (decisao: DecisaoRevisao) =>
        com((): Resultado<ResultadoRevisao> => {
          const { rodada } = decisao;
          if (!Number.isInteger(rodada) || rodada < 1 || rodada > MAX_RODADA) {
            return invalido("rodada");
          }
          const o = ocorrencias.get(decisao.ocorrenciaId);
          if (o === undefined) return naoEncontrado();
          // Already decided by another manager, or the candidates are of another round.
          if (o.demandaId !== null || o.rodada !== rodada) return conflito();
          if (decisao.decisao === "REPROCESSAR") {
            // DEMO ASSUMPTION: the demo has no matching, so the occurrence is back in review
            // at once, in a new round, with the same candidates.
            o.rodada += 1;
            return ok({ decisao: "REPROCESSAR" });
          }
          if (decisao.decisao === "ASSOCIAR") {
            const listada = itemRevisao(o)?.candidatas.some(
              (c) => c.demanda.id === decisao.demandaId,
            );
            const d = demandaVisivel(decisao.demandaId);
            if (listada !== true || d === undefined) return invalido("demandaId");
            // A closed demanda is refused with its own failure, never the "already decided"
            // conflict above, and nothing is written.
            if (encerrada(d)) {
              return falhou({
                tipo: "requisicaoInvalida",
                campos: ["demandaId"],
                causa: "demandaEncerrada",
              });
            }
            o.demandaId = d.id;
            o.origem = "REVISAO";
            o.revisadaPor = NOME_GESTOR_DEMO;
            d.versao += 1;
            return ok({ decisao: "ASSOCIAR", demandaId: d.id });
          }
          const nova = criarDemanda(o, 50);
          o.demandaId = nova.id;
          o.origem = "REVISAO";
          o.revisadaPor = NOME_GESTOR_DEMO;
          return ok({ decisao: "NOVA_DEMANDA", demandaId: nova.id });
        }),
    };
  }

  const administracaoPara = criarAdministracaoDemo({
    agora,
    sessaoValida,
    papel: papelDemo,
    nomeGestor: NOME_GESTOR_DEMO,
  });

  // Demo profile: the name lives in memory; no photo storage (production focus, ADR-021).
  let nomeDemo = NOME_GESTOR_DEMO;
  const perfilDemo = () => ({
    nome: nomeDemo,
    email: "gestora.ficticia@exemplo.test",
    papel: papelDemo,
  });
  const perfilPara = (token: TokenSessao): PerfilGestor => ({
    async perfil() {
      return sessaoValida(token) ? ok(perfilDemo()) : falhou({ tipo: "naoAutenticado" });
    },
    async atualizarNome(nome) {
      if (!sessaoValida(token)) return falhou({ tipo: "naoAutenticado" });
      const limpo = nome.trim().replace(/\s+/g, " ");
      if (limpo.length < 2 || limpo.length > 120) return falhou({ tipo: "requisicaoInvalida", campos: ["nome"] });
      nomeDemo = limpo;
      return ok(perfilDemo());
    },
    async trocarFoto() {
      return falhou({ tipo: "servicoIndisponivel" });
    },
    async removerFoto() {
      return sessaoValida(token) ? ok(perfilDemo()) : falhou({ tipo: "naoAutenticado" });
    },
    async foto() {
      return falhou({ tipo: "naoEncontrado" });
    },
  });

  return {
    modo: "demo",
    autenticacao,
    repositorioPara,
    administracaoPara,
    perfilPara,
  };
}
