/**
 * Domain of the manager panel. These shapes started from the proposed backend
 * contract (spec B1 to B14) and are not backend facts: the HTTP adapter
 * (`painel-http.ts`) maps the published contract (`docs/API_CONTRACT.md`) onto
 * them, the screens do not. Dates are ISO-8601 UTC
 * strings (backend `Instant`). Domain terms keep their Portuguese names.
 */

export type StatusDemanda = "ABERTA" | "EM_ANDAMENTO" | "RESOLVIDA" | "REJEITADA";

export const STATUS_ABERTOS: readonly StatusDemanda[] = ["ABERTA", "EM_ANDAMENTO"];
export const STATUS_ENCERRADOS: readonly StatusDemanda[] = ["RESOLVIDA", "REJEITADA"];

/**
 * `USUARIO` exists in the backend enum but never signs in to the panel (spec A1);
 * it stays in the type so an unexpected role is refused instead of crashing.
 */
export type Papel = "SERVIDOR_PUBLICO" | "ADMINISTRADOR" | "USUARIO";

/** Roles allowed in the panel. `ADMINISTRADOR` is also a servidor (spec A2). */
export const PAPEIS_DO_PAINEL: readonly Papel[] = ["SERVIDOR_PUBLICO", "ADMINISTRADOR"];

export function papelPermitidoNoPainel(papel: Papel): boolean {
  return PAPEIS_DO_PAINEL.includes(papel);
}

/**
 * The signed-in manager. `fotoVersao`: when the profile photo last changed (ISO-8601), absent
 * without a photo (the initials are shown); only `GET /gestor/me` carries it.
 */
export type Gestor = { nome: string; papel: Papel; fotoVersao?: string };

/** The caller's own profile ("Meu perfil", backend V19). The e-mail is read-only. */
export type PerfilDoGestor = { nome: string; email: string; papel: Papel; fotoVersao?: string };

/** Opaque backend session token. Server only; never reaches a Client Component. */
export type TokenSessao = string;

export type SessaoGestor = {
  token: TokenSessao;
  /** Expiry of the backend session, ISO-8601 UTC. */
  expiraEm: string;
  gestor: Gestor;
};

/** E-mail and password sign-in (`POST /gestor/sessao/senha`). Never logged, never in a URL. */
export type PedidoEntradaSenha = { email: string; senha: string };

/**
 * A staff link (V18): its token (43 base64url characters, read from the URL fragment by the page)
 * and, to accept it, the new password.
 */
export type PedidoConvite = { token: string };
export type PedidoAceiteConvite = { token: string; senha: string };

/** What the link page may show before the password is created. */
export type ConsultaConvite = {
  tipo: "CONVITE" | "REDEFINICAO";
  papel: PapelAutorizavel;
  emailMascarado: string;
  /** When the link stops working (ISO-8601 UTC); absent on an older backend. */
  expiraEm?: string;
};

/**
 * A staff member of the allowlist (`GET /gestor/admin/servidores`, backend
 * `GestorAdminResource`; PW5, access by invitation V18). `vinculado`: the invitation was accepted
 * (the person can sign in). `convite`: only on a pending row (active, not accepted): when its open
 * invitation expires (absent when there is none) and whether it still works. `eu`: this row is the
 * signed-in manager's own (the backend derives it from the token). `ultimoLoginEm` is absent until
 * the first login. Dates are ISO-8601 UTC. The backend never returns the Google `sub`, who
 * authorized the row, tokens or links.
 */
export type Servidor = {
  id: number;
  nome: string;
  email: string;
  papel: PapelAutorizavel;
  ativo: boolean;
  vinculado: boolean;
  eu: boolean;
  criadoEm: string;
  ultimoLoginEm?: string;
  convite?: ConvitePendente;
};

/** The pending invitation of a row: `expiraEm` absent when no link is open. */
export type ConvitePendente = { expiraEm?: string; valido: boolean };

/** Roles an administrator may grant (`USUARIO` is a backend `400`). Case-sensitive on the wire. */
export type PapelAutorizavel = "SERVIDOR_PUBLICO" | "ADMINISTRADOR";

export const PAPEIS_AUTORIZAVEIS: readonly PapelAutorizavel[] = [
  "SERVIDOR_PUBLICO",
  "ADMINISTRADOR",
];

export type AutorizarServidor = { email: string; papel: PapelAutorizavel };

/**
 * A staff link just made (invite, resend, new password). `emailEnviado`: the e-mail went out.
 * `link`: present only when it did not, for the administrator to copy once; it may be relative
 * (`/convite#…`) when the backend has no panel URL. `expiraEm`: when the link stops working.
 */
export type LinkGerado = {
  servidor: Servidor;
  emailEnviado: boolean;
  link?: string;
  expiraEm: string;
};

/** `novo`: `201`, a new row; otherwise a pending or deactivated row invited again (`200`). */
export type ServidorConvidado = LinkGerado & { novo: boolean };

export type Categoria = { id: number; codigo: string; nome: string };

export type DemandaResumo = {
  id: number;
  categoria: Categoria;
  status: StatusDemanda;
  relatos: number;
  criadoEm: string;
  encerradoEm?: string;
  /** Official protocol, filled by a manager. */
  numeroProtocolo?: string;
  endereco?: string;
  bairro?: string;
};

export type Aba = "abertas" | "encerradas";

/** Largest page size of the queue and of the occurrence listing (backend rule). */
export const MAX_TAMANHO_PAGINA = 100;

/** Deepest offset of the queue, `(pagina - 1) * tamanho` (backend rule). */
export const MAX_DESLOCAMENTO_FILA = 10_000;

export type FiltroFila = {
  aba: Aba;
  /** Must belong to the tab. */
  status?: StatusDemanda;
  categoriaId?: number;
  bairro?: string;
  /** Free text: protocol, address or tracking code. */
  q?: string;
  /** 1-based. */
  pagina: number;
  tamanho: number;
};

export type PaginaFila = {
  itens: readonly DemandaResumo[];
  /** Total of the current filtered query (all pages). */
  total: number;
  totaisPorAba: { abertas: number; encerradas: number };
};

export type EventoHistorico = {
  status: StatusDemanda;
  /** Status before the change; absent when the backend does not say. */
  statusAnterior?: StatusDemanda;
  em: string;
  /** Absent when the system made the change. */
  gestorNome?: string;
  /** Reason of a reopening. Free text typed by a manager: render as text only, never log. */
  motivo?: string;
};

/**
 * A demanda absorbed directly into this one by a union (`unioes` of the detail, oldest first).
 * Free text (`gestorNome`, `numeroProtocolo`) is rendered as text only. The absorbed id answers
 * `404` on the detail route, so it is shown without a link.
 */
export type UniaoDemanda = {
  demandaId: number;
  numeroProtocolo?: string;
  em: string;
  gestorNome: string;
};

export type DemandaDetalhe = DemandaResumo & {
  raioAgrupamentoMetros: number;
  historico: readonly EventoHistorico[];
  /** Demandas absorbed into this one by a union; `[]` when none. */
  unioes: readonly UniaoDemanda[];
  /**
   * Statuses the manager may move this demanda to. For a closed demanda these are the
   * reopening targets (used by the screens), so a non-empty list does NOT mean open:
   * check the status and `encerradoEm`.
   */
  transicoesPermitidas: readonly StatusDemanda[];
  /** Optimistic-concurrency token; send it back on every mutation. */
  versao: string;
  totalOcorrencias: number;
  /**
   * Position SNAPPED to the backend's privacy grid (about 55 m), for the mini-map. Absent when the
   * backend does not send it. Never a citizen's exact point.
   */
  posicao?: Posicao;
};

/** WGS-84 degrees. */
export type Posicao = { latitude: number; longitude: number };

/** One open demanda on the panel map (`GET /gestor/demandas/mapa`). */
export type DemandaNoMapa = {
  id: number;
  categoria: Categoria;
  status: StatusDemanda;
  relatos: number;
  /** 1-based rank in the queue of open demandas. */
  posicaoFila: number;
  /** Snapped to the privacy grid: several demandas may share one point. */
  posicao: Posicao;
  criadoEm: string;
  numeroProtocolo?: string;
};

export type MapaDemandas = {
  itens: readonly DemandaNoMapa[];
  /** More open demandas exist than were returned. */
  truncado: boolean;
};

export type OrigemOcorrencia = "AUTOMATICA" | "REVISAO" | "MANUAL";

export type ImagemRef = { id: string };

export type Ocorrencia = {
  id: number;
  criadoEm: string;
  /** Free text from a citizen: render as text only. */
  descricao: string;
  precisaoGps?: number;
  distanciaMetros: number;
  /** Whether the author has an account. The identity is never exposed (A3). */
  identificada: boolean;
  /** Who last linked the occurrence to the demanda; absent when the backend does not say. */
  origem?: OrigemOcorrencia;
  revisadaPor?: string;
  imagens: readonly ImagemRef[];
};

export type PaginaOcorrencias = {
  itens: readonly Ocorrencia[];
  total: number;
};

export type PaginacaoOcorrencias = { pagina: number; tamanho: number };

export type AlterarSituacao = {
  demandaId: number;
  status: StatusDemanda;
  /**
   * Official protocol (1 to 50 code points). Required to enter `EM_ANDAMENTO` when the
   * demanda has none; immutable once defined. Never log.
   */
  numeroProtocolo?: string;
  /** Reason, required when reopening and forbidden otherwise. Never log. */
  motivo?: string;
  versao: string;
};

export type CandidataUniao = {
  demanda: DemandaResumo;
  /** Optimistic-concurrency token of the candidate: send it back as `versaoOrigem`. */
  versao: string;
  distanciaMetros: number;
};

export type UnirDemandas = {
  /** Demanda that stays. */
  demandaId: number;
  /** Demanda absorbed. */
  origemId: number;
  /** `versao` of the demanda that stays. */
  versao: string;
  /** `versao` of the absorbed demanda. */
  versaoOrigem: string;
};

export type SepararOcorrencia = {
  ocorrenciaId: number;
  /** The demanda the manager is seeing the occurrence in. */
  demandaId: number;
  /** The `versao` of that demanda. */
  versao: string;
};

export type CorrigirCategoria = SepararOcorrencia & {
  /** The new category. */
  categoriaId: number;
};

/**
 * `reavaliacao: false`: the occurrence was the only one, so the whole demanda (`demandaId`) took
 * the category. `true`: the occurrence left the demanda and is matched again; it has no demanda
 * meanwhile.
 */
export type ResultadoCategoria =
  | { reavaliacao: false; demandaId: number }
  | { reavaliacao: true };

/** Deepest offset of the review list, `(pagina - 1) * tamanho` (backend rule). */
export const MAX_DESLOCAMENTO_REVISOES = 10_000;

/** Largest `rodada` (matching round) of a review; the smallest is 1 (backend rule). */
export const MAX_RODADA = 32_767;

/** Item of the review list. Carries no tracking code nor free text. */
export type ItemFilaRevisao = {
  ocorrenciaId: number;
  categoria: Categoria;
  criadoEm: string;
  /** How many candidates the current round has (may be 0). */
  candidatas: number;
};

export type PaginaRevisoes = {
  itens: readonly ItemFilaRevisao[];
  total: number;
};

export type PaginacaoRevisoes = { pagina: number; tamanho: number };

/** The occurrence of a review detail. It has no distance, origin or reviewer. */
export type OcorrenciaEmRevisao = {
  id: number;
  /** Canonical tracking code (8 Crockford characters). A read capability: never log it. */
  codigoRastreio: string;
  categoria: Categoria;
  criadoEm: string;
  /** Free text from a citizen: render as text only. */
  descricao: string;
  precisaoGps?: number;
  /** Whether the author has an account. The identity is never exposed (A3). */
  identificada: boolean;
  imagens: readonly ImagemRef[];
  /** Approximate street and neighbourhood of the snapped point (backend V17); absent until filled. */
  endereco?: string;
  bairro?: string;
};

export type CandidataRevisao = {
  demanda: DemandaResumo;
  /** Signals in 0..1; an absent signal means "Sem dado". */
  scoreLocalizacao?: number;
  scoreImagem?: number;
  scoreDescricao?: number;
  scoreFinal: number;
  distanciaMetros: number;
  raioMetros: number;
  imagens: readonly ImagemRef[];
  /**
   * Text of the demanda's original report (its oldest occurrence): a demanda has no text of its own.
   * Absent when the backend sends none. Free text from a citizen: render as text only.
   */
  descricao?: string;
};

/** Review detail of one occurrence. */
export type ItemRevisao = {
  ocorrencia: OcorrenciaEmRevisao;
  /** Matching round (1 to `MAX_RODADA`); send it back with the decision. */
  rodada: number;
  /** 0 to N candidates, highest `scoreFinal` first. */
  candidatas: readonly CandidataRevisao[];
};

export type DecisaoRevisao =
  | { decisao: "ASSOCIAR"; ocorrenciaId: number; demandaId: number; rodada: number }
  | { decisao: "NOVA_DEMANDA"; ocorrenciaId: number; rodada: number }
  /** Sends the occurrence back to matching. */
  | { decisao: "REPROCESSAR"; ocorrenciaId: number; rodada: number };

/** `demandaId` is the demanda the occurrence ended up in; a reprocessing has none. */
export type ResultadoRevisao =
  | { decisao: "ASSOCIAR" | "NOVA_DEMANDA"; demandaId: number }
  | { decisao: "REPROCESSAR" };

export type Contadores = { demandasNaoEncerradas: number; revisoes: number };

export type FotoBytes = {
  /** Backed by a plain `ArrayBuffer`, so the proxy can send them as they are, without a copy. */
  bytes: Uint8Array<ArrayBuffer>;
  /** Allow-list: `image/jpeg` or `image/png`. */
  contentType: "image/jpeg" | "image/png";
};
