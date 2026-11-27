/**
 * Domain of the manager panel. These shapes follow the PROPOSED backend
 * contract (spec B1 to B14) and are not backend facts: the real adapters (T15)
 * adjust to the published contract, the screens do not. Dates are ISO-8601 UTC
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

export type Gestor = { nome: string; papel: Papel };

/** Opaque backend session token. Server only; never reaches a Client Component. */
export type TokenSessao = string;

export type SessaoGestor = {
  token: TokenSessao;
  /** Expiry of the backend session, ISO-8601 UTC. */
  expiraEm: string;
  gestor: Gestor;
};

/**
 * Start of a sign-in (`POST /gestor/sessao/nonce`): `nonce` goes to Google as
 * the OAuth `nonce`; `vinculo` is a secret that only the sealed login cookie
 * holds and that is sent back with the ID token. `expiraEm` is ISO-8601 UTC.
 */
export type InicioLogin = { nonce: string; vinculo: string; expiraEm: string };

/** The ID token the server obtained from Google and the `vinculo` of its nonce. */
export type PedidoEntrada = { idToken: string; vinculo: string };

/**
 * Stand-in "ID token" of demo mode, where nothing contacts Google. Only the demo
 * implementation accepts it; the real backend rejects it as an invalid token.
 */
export const ID_TOKEN_DEMO = "demo-sem-google";

/**
 * A staff member of the allowlist (`GET /gestor/admin/servidores`, backend
 * `GestorAdminResource`; PW5). `vinculado`: the Google account was linked (first
 * login done). `eu`: this row is the signed-in manager's own (the backend derives it from the
 * token; an older backend that omits it reads as `false`). `ultimoLoginEm` is absent until the
 * first login. Dates are ISO-8601 UTC. The backend never returns the Google `sub` nor who
 * authorized the row.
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
};

/** Roles an administrator may grant (`USUARIO` is a backend `400`). Case-sensitive on the wire. */
export type PapelAutorizavel = "SERVIDOR_PUBLICO" | "ADMINISTRADOR";

export const PAPEIS_AUTORIZAVEIS: readonly PapelAutorizavel[] = [
  "SERVIDOR_PUBLICO",
  "ADMINISTRADOR",
];

export type AutorizarServidor = { email: string; papel: PapelAutorizavel };

/** `201` is a new row, `200` a deactivated row that was reactivated. */
export type ServidorAutorizado = { servidor: Servidor; reativado: boolean };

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

export type DemandaDetalhe = DemandaResumo & {
  raioAgrupamentoMetros: number;
  historico: readonly EventoHistorico[];
  /**
   * Statuses the manager may move this demanda to. For a closed demanda these are the
   * reopening targets (used by the screens), so a non-empty list does NOT mean open:
   * check the status and `encerradoEm`.
   */
  transicoesPermitidas: readonly StatusDemanda[];
  /** Optimistic-concurrency token; send it back on every mutation. */
  versao: string;
  totalOcorrencias: number;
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
  distanciaMetros: number;
};

export type UnirDemandas = {
  /** Demanda that stays. */
  demandaId: number;
  /** Demanda absorbed. */
  origemId: number;
  versao: string;
};

export type OcorrenciaEmRevisao = Ocorrencia & {
  /** Canonical tracking code (8 Crockford characters). */
  codigoRastreio: string;
  categoria: Categoria;
  endereco?: string;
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
};

export type ItemRevisao = {
  ocorrencia: OcorrenciaEmRevisao;
  /** 0 to N candidates, highest `scoreFinal` first. */
  candidatas: readonly CandidataRevisao[];
};

export type DecisaoRevisao =
  | { decisao: "ASSOCIAR"; ocorrenciaId: number; demandaId: number }
  | { decisao: "NAO_ASSOCIAR"; ocorrenciaId: number };

export type Contadores = { demandasNaoEncerradas: number; revisoes: number };

export type FotoBytes = {
  /** Backed by a plain `ArrayBuffer`, so the proxy can send them as they are, without a copy. */
  bytes: Uint8Array<ArrayBuffer>;
  /** Allow-list: `image/jpeg` or `image/png`. */
  contentType: "image/jpeg" | "image/png";
};
